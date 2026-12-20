#![no_std]

//! # Bastione Quantum Readiness Registry
//!
//! A public, queryable record of each Bastione vault's control mode, so any
//! Stellar dApp can ask "is this treasury quantum-safe?" before it interacts.
//!
//! - `attest(vault)` is permissionless. It accepts only vaults deployed by the
//!   trusted factory, reads the vault's own `get_status()` and the WASM hash
//!   the vault currently resolves to, and stores a snapshot.
//! - `is_quantum_safe(vault)` does not rely on a snapshot: it reads the vault
//!   live, so it cannot be stale.
//!
//! An attestation states what the vault's code reported at a ledger. It does
//! not vouch for the people holding the keys.

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, vec, Address, BytesN, Env,
    Executable, IntoVal, String, Symbol, Vec,
};

pub const TTL_THRESHOLD: u32 = 1_000;
pub const TTL_EXTEND_TO: u32 = 535_680;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum RegistryError {
    NotABastioneVault = 1,
    VaultUnreadable = 2,
}

/// Mirror of `bastione_vault::VaultStatus`.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct VaultStatus {
    pub version: u32,
    pub quantum_locked: bool,
    pub quantum_locked_at: Option<u64>,
    pub frozen: bool,
    pub ed25519_root: Address,
    pub mldsa_pk_hash: BytesN<32>,
    pub root_key_count: u32,
    pub root_threshold: u32,
    pub guardian_count: u32,
    pub guardian_threshold: u32,
    pub has_passkey: bool,
    pub verifier: Address,
    pub policy: Address,
    pub factory: Address,
    pub nonce: u64,
    pub agent_count: u32,
    pub channel: String,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Attestation {
    pub vault: Address,
    pub version: u32,
    pub quantum_locked: bool,
    pub frozen: bool,
    pub mldsa_pk_hash: BytesN<32>,
    pub root_key_count: u32,
    pub root_threshold: u32,
    pub guardian_count: u32,
    pub wasm_hash: BytesN<32>,
    pub attested_at: u64,
    pub ledger: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum DataKey {
    Factory,
    Attested,
    Attestation(Address),
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Attested {
    #[topic]
    pub vault: Address,
    pub quantum_locked: bool,
    pub root_key_count: u32,
    pub root_threshold: u32,
    pub mldsa_pk_hash: BytesN<32>,
}

#[contract]
pub struct BastioneRegistryContract;

#[contractimpl]
impl BastioneRegistryContract {
    pub fn __constructor(env: Env, factory: Address) {
        let s = env.storage().instance();
        s.set(&DataKey::Factory, &factory);
        s.set(&DataKey::Attested, &Vec::<Address>::new(&env));
        s.extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
    }

    pub fn version(_env: Env) -> u32 {
        1
    }

    pub fn factory(env: Env) -> Address {
        env.storage().instance().get(&DataKey::Factory).unwrap()
    }

    /// Record (or refresh) the attestation for `vault`. Anyone may call it.
    pub fn attest(env: Env, vault: Address) -> Attestation {
        if !from_factory(&env, &vault) {
            soroban_sdk::panic_with_error!(&env, RegistryError::NotABastioneVault);
        }
        let status = read_status(&env, &vault)
            .unwrap_or_else(|| soroban_sdk::panic_with_error!(&env, RegistryError::VaultUnreadable));
        let wasm_hash = match vault.executable() {
            Some(Executable::Wasm(h)) => h,
            _ => soroban_sdk::panic_with_error!(&env, RegistryError::VaultUnreadable),
        };

        let attestation = Attestation {
            vault: vault.clone(),
            version: status.version,
            quantum_locked: status.quantum_locked,
            frozen: status.frozen,
            mldsa_pk_hash: status.mldsa_pk_hash.clone(),
            root_key_count: status.root_key_count,
            root_threshold: status.root_threshold,
            guardian_count: status.guardian_count,
            wasm_hash,
            attested_at: env.ledger().timestamp(),
            ledger: env.ledger().sequence(),
        };

        let key = DataKey::Attestation(vault.clone());
        let is_new = !env.storage().persistent().has(&key);
        env.storage().persistent().set(&key, &attestation);
        env.storage()
            .persistent()
            .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
        if is_new {
            let mut list: Vec<Address> = env.storage().instance().get(&DataKey::Attested).unwrap();
            list.push_back(vault.clone());
            env.storage().instance().set(&DataKey::Attested, &list);
        }
        env.storage()
            .instance()
            .extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);

        Attested {
            vault,
            quantum_locked: attestation.quantum_locked,
            root_key_count: attestation.root_key_count,
            root_threshold: attestation.root_threshold,
            mldsa_pk_hash: attestation.mldsa_pk_hash.clone(),
        }
        .publish(&env);
        attestation
    }

    /// The stored snapshot for `vault`, if it was ever attested.
    pub fn get_attestation(env: Env, vault: Address) -> Option<Attestation> {
        env.storage().persistent().get(&DataKey::Attestation(vault))
    }

    /// Live check: `true` only when `address` is a vault of the trusted
    /// factory and that vault reports Quantum Lock right now. Any other
    /// address, including an ordinary account, returns `false`.
    pub fn is_quantum_safe(env: Env, address: Address) -> bool {
        if !from_factory(&env, &address) {
            return false;
        }
        match read_status(&env, &address) {
            Some(status) => status.quantum_locked,
            None => false,
        }
    }

    /// `true` when `address` is a vault deployed by the trusted factory.
    pub fn is_bastione_vault(env: Env, address: Address) -> bool {
        from_factory(&env, &address)
    }

    pub fn list_attested(env: Env) -> Vec<Address> {
        env.storage().instance().get(&DataKey::Attested).unwrap()
    }

    pub fn count(env: Env) -> u32 {
        Self::list_attested(env).len()
    }
}

fn from_factory(env: &Env, vault: &Address) -> bool {
    let factory: Address = env.storage().instance().get(&DataKey::Factory).unwrap();
    let res = env.try_invoke_contract::<bool, soroban_sdk::Error>(
        &factory,
        &Symbol::new(env, "is_vault"),
        vec![env, vault.clone().into_val(env)],
    );
    matches!(res, Ok(Ok(true)))
}

fn read_status(env: &Env, vault: &Address) -> Option<VaultStatus> {
    let res = env.try_invoke_contract::<VaultStatus, soroban_sdk::Error>(
        vault,
        &Symbol::new(env, "get_status"),
        vec![env],
    );
    match res {
        Ok(Ok(status)) => Some(status),
        _ => None,
    }
}

#[cfg(test)]
mod test;
