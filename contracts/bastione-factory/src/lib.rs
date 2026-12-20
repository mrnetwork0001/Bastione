#![no_std]

//! # Bastione Factory
//!
//! Protocol 28 (CAP-0085) shared-executable fleet factory.
//!
//! The factory owns an executable reference entry (`ExecutableRefs`) keyed by
//! `"bastione-vault"` that points at the active `bastione-vault` WASM hash.
//! Every org vault is deployed with `ContractExecutable::ExternalRef` pointing
//! at that entry, so one transaction that updates the entry patches every
//! deployed vault to the new code.
//!
//! ## Upgrade governance
//! - Default (one admin, no timelock): `upgrade_fleet(new_wasm_hash)` upgrades
//!   the whole fleet in a single transaction.
//! - Governed (`configure_governance`): several admins, an approval threshold
//!   and a timelock. An upgrade is proposed, approved by the threshold of
//!   admins, optionally rolled to chosen **canary** vaults first, and executed
//!   for the whole fleet only after the timelock has passed.
//!
//! ## Canary channel
//! A second executable reference entry, `"bastione-vault-canary"`, holds the
//! proposed WASM hash. `canary_upgrade(vault)` asks that vault to repoint its
//! executable at the canary entry, so it alone runs the new code while the
//! rest of the fleet stays on the stable entry.

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, vec, Address, Bytes,
    BytesN, ContractExecutable, ContractExecutableRef, Env, IntoVal, String, Symbol, Vec,
};

pub const VAULT_TAG: &str = "bastione-vault";
pub const CANARY_TAG: &str = "bastione-vault-canary";
pub const MAX_ADMINS: u32 = 8;

pub const TTL_THRESHOLD: u32 = 1_000;
pub const TTL_EXTEND_TO: u32 = 535_680;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum FactoryError {
    NoWasmHash = 1,
    InvalidWasmHash = 2,
    DeployFailed = 3,
    NotAdmin = 4,
    GovernanceRequired = 5,
    InvalidGovernance = 6,
    ProposalPending = 7,
    NoProposal = 8,
    AlreadyApproved = 9,
    NotEnoughApprovals = 10,
    TimelockNotElapsed = 11,
    NotAVault = 12,
    AlreadyCanary = 13,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum DataKey {
    Verifier,
    Policy,
    Vaults,
    Admins,
    Threshold,
    Timelock,
    Proposal,
    ProposalCount,
    IsVault(Address),
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct FactoryConfig {
    pub admin: Address,
    pub verifier: Address,
    pub policy: Address,
    pub tag: String,
    pub current_wasm_hash: BytesN<32>,
    pub vault_count: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Governance {
    pub admins: Vec<Address>,
    pub threshold: u32,
    pub timelock_secs: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct UpgradeProposal {
    pub id: u32,
    pub new_wasm_hash: BytesN<32>,
    pub proposer: Address,
    pub approvals: Vec<Address>,
    pub created_at: u64,
    /// Earliest ledger timestamp at which `execute_upgrade` may run.
    pub eta: u64,
    pub canaries: Vec<Address>,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct VaultDeployed {
    #[topic]
    pub vault: Address,
    pub salt: BytesN<32>,
    pub wasm_hash: BytesN<32>,
    pub vault_count: u32,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct FleetUpgraded {
    #[topic]
    pub admin: Address,
    pub old_wasm_hash: BytesN<32>,
    pub new_wasm_hash: BytesN<32>,
    pub vault_count: u32,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct UpgradeProposed {
    #[topic]
    pub id: u32,
    pub proposer: Address,
    pub new_wasm_hash: BytesN<32>,
    pub eta: u64,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct UpgradeApproved {
    #[topic]
    pub id: u32,
    pub admin: Address,
    pub approvals: u32,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct CanaryUpgraded {
    #[topic]
    pub id: u32,
    #[topic]
    pub vault: Address,
    pub new_wasm_hash: BytesN<32>,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct UpgradeCancelled {
    #[topic]
    pub id: u32,
    pub admin: Address,
}

#[contract]
pub struct BastioneFactoryContract;

#[contractimpl]
impl BastioneFactoryContract {
    /// Initialize the factory and publish the shared executable entry.
    ///
    /// `initial_vault_wasm_hash` must be the hash of a WASM blob already
    /// uploaded to the network (e.g. via `stellar contract upload`). The
    /// factory starts with one admin, an approval threshold of 1 and no
    /// timelock.
    pub fn __constructor(
        env: Env,
        admin: Address,
        initial_vault_wasm_hash: BytesN<32>,
        verifier: Address,
        policy: Address,
    ) {
        let tag = String::from_str(&env, VAULT_TAG);
        env.executable_refs().set(&tag, &initial_vault_wasm_hash);
        env.executable_refs()
            .extend_ttl(&tag, TTL_THRESHOLD, TTL_EXTEND_TO);

        let storage = env.storage().instance();
        storage.set(&DataKey::Admins, &vec![&env, admin]);
        storage.set(&DataKey::Threshold, &1u32);
        storage.set(&DataKey::Timelock, &0u64);
        storage.set(&DataKey::ProposalCount, &0u32);
        storage.set(&DataKey::Verifier, &verifier);
        storage.set(&DataKey::Policy, &policy);
        storage.set(&DataKey::Vaults, &Vec::<Address>::new(&env));
        storage.extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
    }

    pub fn version(_env: Env) -> u32 {
        2
    }

    /// Deploy a new org vault backed by the factory's shared executable.
    ///
    /// Permissionless: anyone can create a vault for their own root keys, but
    /// all vaults share the factory's code, so governance upgrades apply to
    /// every vault at once.
    pub fn deploy_vault(
        env: Env,
        salt: BytesN<32>,
        ed25519_root: Address,
        mldsa_root_pk: Bytes,
    ) -> Address {
        let tag = String::from_str(&env, VAULT_TAG);
        let wasm_hash = stable_hash(&env);

        let factory = env.current_contract_address();
        let verifier: Address = env.storage().instance().get(&DataKey::Verifier).unwrap();
        let policy: Address = env.storage().instance().get(&DataKey::Policy).unwrap();

        let deployer = env.deployer().with_current_contract(salt.clone());
        let vault = deployer.deploy_contract(
            ContractExecutable::ExternalRef(ContractExecutableRef {
                owner: factory.clone(),
                tag,
            }),
            (factory, verifier, policy, ed25519_root, mldsa_root_pk),
        );

        let mut vaults = vault_list(&env);
        vaults.push_back(vault.clone());
        env.storage().instance().set(&DataKey::Vaults, &vaults);
        env.storage()
            .instance()
            .extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);

        let key = DataKey::IsVault(vault.clone());
        env.storage().persistent().set(&key, &true);
        env.storage()
            .persistent()
            .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);

        VaultDeployed {
            vault: vault.clone(),
            salt,
            wasm_hash,
            vault_count: vaults.len(),
        }
        .publish(&env);

        vault
    }

    // ------------------------------------------------------------------
    // Direct upgrade (single admin, no timelock)
    // ------------------------------------------------------------------

    /// Atomically upgrade every vault in the fleet to `new_vault_wasm_hash`.
    ///
    /// Available only while the factory has an approval threshold of 1 and no
    /// timelock; otherwise it reverts with `GovernanceRequired` and upgrades
    /// must go through `propose_upgrade`. Returns the previous WASM hash.
    pub fn upgrade_fleet(env: Env, new_vault_wasm_hash: BytesN<32>) -> BytesN<32> {
        let gov = governance(&env);
        if gov.threshold != 1 || gov.timelock_secs != 0 {
            fail(&env, FactoryError::GovernanceRequired);
        }
        if env.storage().instance().has(&DataKey::Proposal) {
            fail(&env, FactoryError::ProposalPending);
        }
        let admin = gov.admins.get_unchecked(0);
        admin.require_auth();

        let old_hash = set_stable(&env, &new_vault_wasm_hash);
        FleetUpgraded {
            admin,
            old_wasm_hash: old_hash.clone(),
            new_wasm_hash: new_vault_wasm_hash,
            vault_count: vault_list(&env).len(),
        }
        .publish(&env);
        old_hash
    }

    // ------------------------------------------------------------------
    // Governed upgrade: multi-admin approval, timelock, canary rollout
    // ------------------------------------------------------------------

    /// Set the admin list, approval threshold and timelock. Callable by an
    /// admin while the current threshold is 1 and no proposal is pending.
    pub fn configure_governance(
        env: Env,
        caller: Address,
        admins: Vec<Address>,
        threshold: u32,
        timelock_secs: u64,
    ) {
        let gov = require_admin(&env, &caller);
        if gov.threshold != 1 {
            fail(&env, FactoryError::GovernanceRequired);
        }
        if env.storage().instance().has(&DataKey::Proposal) {
            fail(&env, FactoryError::ProposalPending);
        }
        if admins.is_empty()
            || admins.len() > MAX_ADMINS
            || threshold == 0
            || threshold > admins.len()
        {
            fail(&env, FactoryError::InvalidGovernance);
        }
        for (i, a) in admins.iter().enumerate() {
            for (j, b) in admins.iter().enumerate() {
                if i != j && a == b {
                    fail(&env, FactoryError::InvalidGovernance);
                }
            }
        }
        let s = env.storage().instance();
        s.set(&DataKey::Admins, &admins);
        s.set(&DataKey::Threshold, &threshold);
        s.set(&DataKey::Timelock, &timelock_secs);
    }

    /// Propose a fleet upgrade. Publishes the new hash on the canary channel
    /// and starts the timelock. The proposer's approval is counted.
    pub fn propose_upgrade(env: Env, caller: Address, new_vault_wasm_hash: BytesN<32>) -> u32 {
        let gov = require_admin(&env, &caller);
        if env.storage().instance().has(&DataKey::Proposal) {
            fail(&env, FactoryError::ProposalPending);
        }

        let canary = String::from_str(&env, CANARY_TAG);
        env.executable_refs().set(&canary, &new_vault_wasm_hash);
        env.executable_refs()
            .extend_ttl(&canary, TTL_THRESHOLD, TTL_EXTEND_TO);

        let s = env.storage().instance();
        let id: u32 = s.get(&DataKey::ProposalCount).unwrap_or(0) + 1;
        let now = env.ledger().timestamp();
        let proposal = UpgradeProposal {
            id,
            new_wasm_hash: new_vault_wasm_hash.clone(),
            proposer: caller.clone(),
            approvals: vec![&env, caller.clone()],
            created_at: now,
            eta: now.saturating_add(gov.timelock_secs),
            canaries: Vec::new(&env),
        };
        s.set(&DataKey::ProposalCount, &id);
        s.set(&DataKey::Proposal, &proposal);

        UpgradeProposed {
            id,
            proposer: caller,
            new_wasm_hash: new_vault_wasm_hash,
            eta: proposal.eta,
        }
        .publish(&env);
        id
    }

    /// Approve the pending proposal. Each admin can approve once.
    pub fn approve_upgrade(env: Env, caller: Address) -> u32 {
        require_admin(&env, &caller);
        let mut proposal = pending(&env);
        if proposal.approvals.contains(&caller) {
            fail(&env, FactoryError::AlreadyApproved);
        }
        proposal.approvals.push_back(caller.clone());
        env.storage().instance().set(&DataKey::Proposal, &proposal);

        UpgradeApproved {
            id: proposal.id,
            admin: caller,
            approvals: proposal.approvals.len(),
        }
        .publish(&env);
        proposal.approvals.len()
    }

    /// Roll the proposed WASM to one vault ahead of the fleet. Needs the
    /// approval threshold but not the timelock: the canary runs during it.
    pub fn canary_upgrade(env: Env, caller: Address, vault: Address) {
        let gov = require_admin(&env, &caller);
        let mut proposal = pending(&env);
        if proposal.approvals.len() < gov.threshold {
            fail(&env, FactoryError::NotEnoughApprovals);
        }
        if !is_vault(&env, &vault) {
            fail(&env, FactoryError::NotAVault);
        }
        if proposal.canaries.contains(&vault) {
            fail(&env, FactoryError::AlreadyCanary);
        }

        set_vault_channel(&env, &vault, CANARY_TAG);
        proposal.canaries.push_back(vault.clone());
        env.storage().instance().set(&DataKey::Proposal, &proposal);

        CanaryUpgraded {
            id: proposal.id,
            vault,
            new_wasm_hash: proposal.new_wasm_hash,
        }
        .publish(&env);
    }

    /// Execute the pending proposal for the whole fleet. Needs the approval
    /// threshold and an elapsed timelock. Canary vaults return to the stable
    /// channel, which now carries the new WASM. Returns the previous hash.
    pub fn execute_upgrade(env: Env, caller: Address) -> BytesN<32> {
        let gov = require_admin(&env, &caller);
        let proposal = pending(&env);
        if proposal.approvals.len() < gov.threshold {
            fail(&env, FactoryError::NotEnoughApprovals);
        }
        if env.ledger().timestamp() < proposal.eta {
            fail(&env, FactoryError::TimelockNotElapsed);
        }

        let old_hash = set_stable(&env, &proposal.new_wasm_hash);
        for vault in proposal.canaries.iter() {
            set_vault_channel(&env, &vault, VAULT_TAG);
        }
        env.storage().instance().remove(&DataKey::Proposal);

        FleetUpgraded {
            admin: caller,
            old_wasm_hash: old_hash.clone(),
            new_wasm_hash: proposal.new_wasm_hash,
            vault_count: vault_list(&env).len(),
        }
        .publish(&env);
        old_hash
    }

    /// Cancel the pending proposal and move any canary vault back to the
    /// stable channel (and so back to the current fleet WASM).
    pub fn cancel_upgrade(env: Env, caller: Address) {
        require_admin(&env, &caller);
        let proposal = pending(&env);
        for vault in proposal.canaries.iter() {
            set_vault_channel(&env, &vault, VAULT_TAG);
        }
        env.storage().instance().remove(&DataKey::Proposal);
        UpgradeCancelled {
            id: proposal.id,
            admin: caller,
        }
        .publish(&env);
    }

    // ------------------------------------------------------------------
    // Views
    // ------------------------------------------------------------------

    pub fn get_governance(env: Env) -> Governance {
        governance(&env)
    }

    pub fn get_proposal(env: Env) -> Option<UpgradeProposal> {
        env.storage().instance().get(&DataKey::Proposal)
    }

    /// `true` when `vault` was deployed by this factory.
    pub fn is_vault(env: Env, vault: Address) -> bool {
        is_vault(&env, &vault)
    }

    /// All vaults deployed by this factory, in deployment order.
    pub fn list_vaults(env: Env) -> Vec<Address> {
        vault_list(&env)
    }

    pub fn vault_count(env: Env) -> u32 {
        vault_list(&env).len()
    }

    /// WASM hash the stable channel resolves to.
    pub fn current_wasm_hash(env: Env) -> BytesN<32> {
        stable_hash(&env)
    }

    /// WASM hash on the canary channel, if a proposal ever published one.
    pub fn canary_wasm_hash(env: Env) -> Option<BytesN<32>> {
        env.executable_refs()
            .get(&String::from_str(&env, CANARY_TAG))
    }

    pub fn vault_tag(env: Env) -> String {
        String::from_str(&env, VAULT_TAG)
    }

    pub fn get_config(env: Env) -> FactoryConfig {
        FactoryConfig {
            admin: governance(&env).admins.get_unchecked(0),
            verifier: env.storage().instance().get(&DataKey::Verifier).unwrap(),
            policy: env.storage().instance().get(&DataKey::Policy).unwrap(),
            tag: String::from_str(&env, VAULT_TAG),
            current_wasm_hash: stable_hash(&env),
            vault_count: vault_list(&env).len(),
        }
    }

    /// Deterministic address of the vault that `deploy_vault(salt, ..)` will create.
    pub fn predict_vault_address(env: Env, salt: BytesN<32>) -> Address {
        env.deployer().with_current_contract(salt).deployed_address()
    }
}

fn fail(env: &Env, e: FactoryError) -> ! {
    soroban_sdk::panic_with_error!(env, e)
}

fn governance(env: &Env) -> Governance {
    let s = env.storage().instance();
    Governance {
        admins: s.get(&DataKey::Admins).unwrap(),
        threshold: s.get(&DataKey::Threshold).unwrap_or(1),
        timelock_secs: s.get(&DataKey::Timelock).unwrap_or(0),
    }
}

/// Requires `caller`'s authorization and that it is one of the admins.
fn require_admin(env: &Env, caller: &Address) -> Governance {
    caller.require_auth();
    let gov = governance(env);
    if !gov.admins.contains(caller) {
        fail(env, FactoryError::NotAdmin);
    }
    gov
}

fn pending(env: &Env) -> UpgradeProposal {
    env.storage()
        .instance()
        .get(&DataKey::Proposal)
        .unwrap_or_else(|| fail(env, FactoryError::NoProposal))
}

fn vault_list(env: &Env) -> Vec<Address> {
    env.storage()
        .instance()
        .get(&DataKey::Vaults)
        .unwrap_or_else(|| Vec::new(env))
}

fn is_vault(env: &Env, vault: &Address) -> bool {
    env.storage()
        .persistent()
        .get(&DataKey::IsVault(vault.clone()))
        .unwrap_or(false)
}

fn stable_hash(env: &Env) -> BytesN<32> {
    env.executable_refs()
        .get(&String::from_str(env, VAULT_TAG))
        .unwrap_or_else(|| fail(env, FactoryError::NoWasmHash))
}

/// Points the stable channel at `new_hash`; returns the previous hash.
fn set_stable(env: &Env, new_hash: &BytesN<32>) -> BytesN<32> {
    let tag = String::from_str(env, VAULT_TAG);
    let old = stable_hash(env);
    env.executable_refs().set(&tag, new_hash);
    env.executable_refs()
        .extend_ttl(&tag, TTL_THRESHOLD, TTL_EXTEND_TO);
    old
}

/// Asks `vault` to repoint its executable at one of this factory's channels.
/// The vault accepts the call because the factory is the direct invoker.
fn set_vault_channel(env: &Env, vault: &Address, tag: &str) {
    let args = vec![env, String::from_str(env, tag).into_val(env)];
    env.invoke_contract::<()>(vault, &Symbol::new(env, "set_channel"), args);
}

#[cfg(test)]
mod test;
