#![no_std]

//! # Bastione Vault
//!
//! Hybrid post-quantum institutional smart treasury account on Stellar
//! Protocol 30.
//!
//! ## Control modes
//! - `Hybrid` (default): root actions are authorized either by the classical
//!   Ed25519 root account (`require_auth`) or by ML-DSA-65 signatures passed as
//!   an argument and verified on-chain through the `mldsa-verifier` contract.
//! - `QuantumLocked`: activated with `quantum_lock()`. Permanently revokes the
//!   classical paths (Ed25519 root and the secp256r1 passkey); every root/admin
//!   action must carry ML-DSA-65 signatures.
//!
//! ## M-of-N post-quantum root
//! The vault holds up to `MAX_ROOT_KEYS` ML-DSA-65 root keys and a threshold.
//! A root action needs valid signatures from at least `threshold` distinct
//! keys over the same action digest. A vault starts as 1-of-1.
//!
//! ## Guardians and emergency freeze
//! A separate set of ML-DSA-65 guardian keys can freeze the vault (any one
//! guardian), unfreeze it (guardian threshold) and, while frozen, replace the
//! root key set (guardian threshold). All of it works after Quantum Lock.
//!
//! ## Passkey (secp256r1 / WebAuthn)
//! An optional passkey can approve transfers in Hybrid mode. It is a classical
//! signer, so Quantum Lock revokes it together with Ed25519.
//!
//! ## Delegated agents
//! `execute_agent_transfer` / `execute_agent_payment` require
//! `agent.require_auth()` and enforce the on-chain spending policy in
//! `bastione-policy`. `execute_agent_payment` also records a payment receipt
//! hash on-chain in the same transaction (x402-style paid API calls).
//!
//! ## Signed action digests
//! Signatures cover `sha256(utf8("bastione:v1|" + action + "|" + vault + "|" +
//! args... + "|" + nonce))`. The `*_digest` views return the exact 32 bytes
//! for the current nonce. Every accepted signature set consumes the nonce, so
//! a signature cannot be replayed.

use soroban_sdk::{
    address_payload::AddressPayload,
    auth::{Context, CustomAccountInterface},
    contract, contracterror, contractevent, contractimpl, contracttype,
    crypto::Hash,
    token, vec, Address, Bytes, BytesN, ContractExecutable, ContractExecutableRef, Env, IntoVal,
    String, Symbol, TryFromVal, Val, Vec,
};

/// Bumped from `1` -> `2` in the v2 WASM to prove Protocol 28 atomic fleet upgrades.
pub const VERSION: u32 = if cfg!(feature = "v2") { 2 } else { 1 };

pub const ML_DSA_65_PK_LEN: u32 = 1952;
pub const ML_DSA_65_SIG_LEN: u32 = 3309;
pub const MAX_AGENTS: u32 = 64;
pub const MAX_ROOT_KEYS: u32 = 5;
pub const MAX_GUARDIANS: u32 = 5;

pub const TTL_THRESHOLD: u32 = 1_000;
pub const TTL_EXTEND_TO: u32 = 535_680;

/// Category used by `execute_agent_transfer`, which names no category.
pub const DEFAULT_CATEGORY: &str = "general";
/// Fixed prefix of WebAuthn `clientDataJSON` for an assertion.
const WEBAUTHN_PREFIX: &[u8] = b"{\"type\":\"webauthn.get\",\"challenge\":\"";

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum VaultError {
    InvalidMldsaKeyLength = 1,
    InvalidEd25519Root = 2,
    QuantumLocked = 3,
    AlreadyQuantumLocked = 4,
    InvalidMldsaSignature = 5,
    InvalidAmount = 6,
    PolicyCallFailed = 7,
    TooManyAgents = 8,
    // Policy errors, mirrored from bastione-policy with vault-specific codes.
    PolicyNotFound = 10,
    AgentRevoked = 11,
    ExceedsPerTxLimit = 12,
    ExceedsDailyLimit = 13,
    RecipientNotAllowed = 14,
    PolicyInvalidAmount = 15,
    InvalidLimit = 16,
    AllowlistTooLarge = 17,
    SessionExpired = 18,
    CategoryNotAllowed = 19,
    ExceedsCategoryBudget = 20,
    InvalidExpiry = 21,
    TooManyCategories = 22,
    // Threshold root, guardians, freeze.
    ThresholdNotMet = 30,
    InvalidThreshold = 31,
    TooManyKeys = 32,
    DuplicateKey = 33,
    UnknownKeyIndex = 34,
    SignaturesNotSorted = 35,
    Frozen = 36,
    NotFrozen = 37,
    NoGuardians = 38,
    // Passkey and receipts.
    NoPasskey = 40,
    InvalidWebAuthn = 41,
    ReceiptAlreadyRecorded = 42,
}

/// Mirror of `bastione_policy::PolicyError` for decoding remote contract errors.
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
enum RemotePolicyError {
    PolicyNotFound = 1,
    AgentRevoked = 2,
    ExceedsPerTxLimit = 3,
    ExceedsDailyLimit = 4,
    RecipientNotAllowed = 5,
    InvalidAmount = 6,
    InvalidLimit = 7,
    AllowlistTooLarge = 8,
    SessionExpired = 9,
    CategoryNotAllowed = 10,
    ExceedsCategoryBudget = 11,
    InvalidExpiry = 12,
    TooManyCategories = 13,
}

/// Mirror of `mldsa_verifier::VerifierError` for decoding remote contract errors.
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
enum RemoteVerifierError {
    UnsupportedLevel = 1,
    InvalidKeyLength = 2,
    InvalidSignatureLength = 3,
    ContextTooLong = 4,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct CategoryBudget {
    pub name: String,
    pub limit: i128,
    pub spent: i128,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PolicyState {
    pub daily_limit: i128,
    pub per_tx_limit: i128,
    pub window_start: u64,
    pub spent_in_window: i128,
    pub allowlist: Vec<Address>,
    pub active: bool,
    pub valid_until: u64,
    pub categories: Vec<CategoryBudget>,
}

/// One ML-DSA-65 signature, tagged with the index of the key that made it.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct MlDsaSig {
    pub key_index: u32,
    pub signature: BytesN<3309>,
}

/// A WebAuthn (passkey) assertion over a 32-byte challenge.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WebAuthnSig {
    pub authenticator_data: Bytes,
    pub client_data_json: Bytes,
    pub signature: BytesN<64>,
}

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

/// On-chain record of an agent payment, keyed by its receipt hash.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Receipt {
    pub agent: Address,
    pub token: Address,
    pub to: Address,
    pub amount: i128,
    pub category: String,
    pub timestamp: u64,
    pub ledger: u32,
}

/// Signature envelope accepted by `__check_auth` when the vault itself is
/// required to authorize a Stellar contract call.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum VaultSignature {
    Ed25519(BytesN<64>),
    MlDsa(Vec<MlDsaSig>),
    Passkey(WebAuthnSig),
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum DataKey {
    Factory,
    Verifier,
    Policy,
    Ed25519Root,
    Ed25519Pubkey,
    QuantumLocked,
    QuantumLockedAt,
    Nonce,
    Agents,
    RootHashes,
    RootThreshold,
    GuardianHashes,
    GuardianThreshold,
    Frozen,
    Passkey,
    Channel,
    RootKey(u32),
    GuardianKey(u32),
    Receipt(BytesN<32>),
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct QuantumLocked {
    #[topic]
    pub vault: Address,
    pub mldsa_pk_hash: BytesN<32>,
    pub timestamp: u64,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AgentAdded {
    #[topic]
    pub vault: Address,
    #[topic]
    pub agent: Address,
    pub daily_limit: i128,
    pub per_tx_limit: i128,
    pub allowlist_len: u32,
    pub valid_until: u64,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AgentRevoked {
    #[topic]
    pub vault: Address,
    #[topic]
    pub agent: Address,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RootTransfer {
    #[topic]
    pub vault: Address,
    #[topic]
    pub token: Address,
    pub to: Address,
    pub amount: i128,
    pub mldsa_signers: u32,
    pub quantum_locked: bool,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PasskeyTransfer {
    #[topic]
    pub vault: Address,
    #[topic]
    pub token: Address,
    pub to: Address,
    pub amount: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AgentTransfer {
    #[topic]
    pub vault: Address,
    #[topic]
    pub agent: Address,
    pub token: Address,
    pub to: Address,
    pub amount: i128,
    pub remaining: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PaymentReceipt {
    #[topic]
    pub vault: Address,
    #[topic]
    pub agent: Address,
    #[topic]
    pub receipt_hash: BytesN<32>,
    pub to: Address,
    pub amount: i128,
    pub category: String,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RootKeysChanged {
    #[topic]
    pub vault: Address,
    pub key_count: u32,
    pub threshold: u32,
    pub by_guardians: bool,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct GuardiansSet {
    #[topic]
    pub vault: Address,
    pub guardian_count: u32,
    pub threshold: u32,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct FreezeChanged {
    #[topic]
    pub vault: Address,
    pub frozen: bool,
    pub timestamp: u64,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ChannelChanged {
    #[topic]
    pub vault: Address,
    pub channel: String,
}

#[contract]
pub struct BastioneVaultContract;

#[contractimpl]
impl BastioneVaultContract {
    /// Initialize a new org vault as a 1-of-1 ML-DSA-65 root in Hybrid mode.
    ///
    /// - `ed25519_root`: classical Stellar account (G...) with root control in
    ///   Hybrid mode.
    /// - `mldsa_root_pk`: 1952-byte FIPS 204 ML-DSA-65 verifying key.
    pub fn __constructor(
        env: Env,
        factory: Address,
        verifier: Address,
        policy: Address,
        ed25519_root: Address,
        mldsa_root_pk: Bytes,
    ) {
        let pk = to_pk(&mldsa_root_pk).unwrap_or_else(|e| fail(&env, e));

        let ed25519_pubkey: BytesN<32> = match ed25519_root.to_payload() {
            Some(AddressPayload::AccountIdPublicKeyEd25519(pk)) => pk,
            _ => fail(&env, VaultError::InvalidEd25519Root),
        };

        let pk_hash = env.crypto().sha256(&Bytes::from(pk.clone())).to_bytes();

        let storage = env.storage().instance();
        storage.set(&DataKey::Factory, &factory);
        storage.set(&DataKey::Verifier, &verifier);
        storage.set(&DataKey::Policy, &policy);
        storage.set(&DataKey::Ed25519Root, &ed25519_root);
        storage.set(&DataKey::Ed25519Pubkey, &ed25519_pubkey);
        storage.set(&DataKey::RootHashes, &vec![&env, pk_hash]);
        storage.set(&DataKey::RootThreshold, &1u32);
        storage.set(&DataKey::GuardianHashes, &Vec::<BytesN<32>>::new(&env));
        storage.set(&DataKey::GuardianThreshold, &0u32);
        storage.set(&DataKey::QuantumLocked, &false);
        storage.set(&DataKey::Frozen, &false);
        storage.set(&DataKey::Nonce, &0u64);
        storage.set(&DataKey::Agents, &Vec::<Address>::new(&env));
        storage.set(&DataKey::Channel, &String::from_str(&env, "bastione-vault"));
        storage.extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);

        put_key(&env, &DataKey::RootKey(0), &pk);
    }

    /// Version reported by the vault executable (`1` in v1, `2` in v2).
    pub fn version(_env: Env) -> u32 {
        VERSION
    }

    /// Current vault status: control mode, key sets, freeze state and nonce.
    pub fn get_status(env: Env) -> VaultStatus {
        let s = env.storage().instance();
        let agents: Vec<Address> = s.get(&DataKey::Agents).unwrap();
        let roots = root_hashes(&env);
        let guardians = guardian_hashes(&env);
        VaultStatus {
            version: VERSION,
            quantum_locked: st_locked(&env),
            quantum_locked_at: s.get(&DataKey::QuantumLockedAt),
            frozen: st_frozen(&env),
            ed25519_root: s.get(&DataKey::Ed25519Root).unwrap(),
            mldsa_pk_hash: roots.get_unchecked(0),
            root_key_count: roots.len(),
            root_threshold: root_threshold(&env),
            guardian_count: guardians.len(),
            guardian_threshold: guardian_threshold(&env),
            has_passkey: s.has(&DataKey::Passkey),
            verifier: s.get(&DataKey::Verifier).unwrap(),
            policy: s.get(&DataKey::Policy).unwrap(),
            factory: s.get(&DataKey::Factory).unwrap(),
            nonce: st_nonce(&env),
            agent_count: agents.len(),
            channel: s.get(&DataKey::Channel).unwrap(),
        }
    }

    pub fn is_quantum_locked(env: Env) -> bool {
        st_locked(&env)
    }

    pub fn is_frozen(env: Env) -> bool {
        st_frozen(&env)
    }

    pub fn nonce(env: Env) -> u64 {
        st_nonce(&env)
    }

    /// SHA-256 hash of root key 0 (the key the vault was deployed with, or the
    /// key installed by the last guardian recovery).
    pub fn mldsa_pk_hash(env: Env) -> BytesN<32> {
        root_hashes(&env).get_unchecked(0)
    }

    /// SHA-256 hashes of every ML-DSA-65 root key, by key index.
    pub fn get_root_key_hashes(env: Env) -> Vec<BytesN<32>> {
        root_hashes(&env)
    }

    /// SHA-256 hashes of every ML-DSA-65 guardian key, by key index.
    pub fn get_guardian_hashes(env: Env) -> Vec<BytesN<32>> {
        guardian_hashes(&env)
    }

    pub fn ed25519_root(env: Env) -> Address {
        env.storage().instance().get(&DataKey::Ed25519Root).unwrap()
    }

    pub fn get_agents(env: Env) -> Vec<Address> {
        env.storage().instance().get(&DataKey::Agents).unwrap()
    }

    pub fn get_receipt(env: Env, receipt_hash: BytesN<32>) -> Option<Receipt> {
        env.storage()
            .persistent()
            .get(&DataKey::Receipt(receipt_hash))
    }

    /// Permanently revoke the classical signers (Ed25519 root and passkey) and
    /// restrict the vault to ML-DSA-65 signatures.
    pub fn quantum_lock(env: Env) -> VaultStatus {
        if st_locked(&env) {
            fail(&env, VaultError::AlreadyQuantumLocked);
        }

        let root: Address = env.storage().instance().get(&DataKey::Ed25519Root).unwrap();
        root.require_auth();

        let now = env.ledger().timestamp();
        env.storage().instance().set(&DataKey::QuantumLocked, &true);
        env.storage().instance().set(&DataKey::QuantumLockedAt, &now);
        env.storage().instance().remove(&DataKey::Passkey);

        QuantumLocked {
            vault: env.current_contract_address(),
            mldsa_pk_hash: root_hashes(&env).get_unchecked(0),
            timestamp: now,
        }
        .publish(&env);

        Self::get_status(env)
    }

    // ------------------------------------------------------------------
    // Signed action digests (views, for the current nonce)
    // ------------------------------------------------------------------

    pub fn root_transfer_digest(env: Env, token: Address, to: Address, amount: i128) -> BytesN<32> {
        d_transfer(&env, "root_transfer", &token, &to, amount)
    }

    pub fn passkey_transfer_digest(
        env: Env,
        token: Address,
        to: Address,
        amount: i128,
    ) -> BytesN<32> {
        d_transfer(&env, "passkey_transfer", &token, &to, amount)
    }

    pub fn add_agent_digest(
        env: Env,
        agent: Address,
        daily_limit: i128,
        per_tx_limit: i128,
        allowlist: Vec<Address>,
        valid_until: u64,
        categories: Vec<CategoryBudget>,
    ) -> BytesN<32> {
        d_add_agent(
            &env,
            &agent,
            daily_limit,
            per_tx_limit,
            &allowlist,
            valid_until,
            &categories,
        )
    }

    pub fn revoke_agent_digest(env: Env, agent: Address) -> BytesN<32> {
        d_addr(&env, "revoke_agent", &agent)
    }

    /// Digest for `add_root_key`, over the SHA-256 hash of the new key.
    pub fn add_root_key_digest(env: Env, pk_hash: BytesN<32>) -> BytesN<32> {
        d_hash(&env, "add_root_key", &pk_hash)
    }

    pub fn set_root_threshold_digest(env: Env, threshold: u32) -> BytesN<32> {
        d_num(&env, "set_root_threshold", threshold as i128)
    }

    /// Digest for `set_guardians`, over the SHA-256 hash of each guardian key.
    pub fn set_guardians_digest(
        env: Env,
        guardian_hashes: Vec<BytesN<32>>,
        threshold: u32,
    ) -> BytesN<32> {
        d_guardians(&env, &guardian_hashes, threshold)
    }

    pub fn set_passkey_digest(env: Env, pubkey: BytesN<65>) -> BytesN<32> {
        let h = env.crypto().sha256(&Bytes::from(pubkey)).to_bytes();
        d_hash(&env, "set_passkey", &h)
    }

    pub fn freeze_digest(env: Env) -> BytesN<32> {
        d_bare(&env, "freeze")
    }

    pub fn unfreeze_digest(env: Env) -> BytesN<32> {
        d_bare(&env, "unfreeze")
    }

    /// Digest for `guardian_recover`, over the SHA-256 hash of the new root key.
    pub fn guardian_recover_digest(env: Env, pk_hash: BytesN<32>) -> BytesN<32> {
        d_hash(&env, "guardian_recover", &pk_hash)
    }

    // ------------------------------------------------------------------
    // Root key set (M-of-N)
    // ------------------------------------------------------------------

    /// Add an ML-DSA-65 root key. Returns the new key's index.
    pub fn add_root_key(env: Env, mldsa_pk: Bytes, sigs: Vec<MlDsaSig>) -> u32 {
        let pk = to_pk(&mldsa_pk).unwrap_or_else(|e| fail(&env, e));
        let pk_hash = env.crypto().sha256(&Bytes::from(pk.clone())).to_bytes();
        let digest = d_hash(&env, "add_root_key", &pk_hash);
        require_root(&env, &digest, &sigs).unwrap_or_else(|e| fail(&env, e));

        let mut hashes = root_hashes(&env);
        if hashes.len() >= MAX_ROOT_KEYS {
            fail(&env, VaultError::TooManyKeys);
        }
        if hashes.contains(&pk_hash) {
            fail(&env, VaultError::DuplicateKey);
        }
        let index = hashes.len();
        put_key(&env, &DataKey::RootKey(index), &pk);
        hashes.push_back(pk_hash);
        env.storage().instance().set(&DataKey::RootHashes, &hashes);

        RootKeysChanged {
            vault: env.current_contract_address(),
            key_count: hashes.len(),
            threshold: root_threshold(&env),
            by_guardians: false,
        }
        .publish(&env);
        index
    }

    /// Set how many distinct root keys must sign a root action.
    pub fn set_root_threshold(env: Env, threshold: u32, sigs: Vec<MlDsaSig>) {
        let digest = d_num(&env, "set_root_threshold", threshold as i128);
        require_root(&env, &digest, &sigs).unwrap_or_else(|e| fail(&env, e));

        let count = root_hashes(&env).len();
        if threshold == 0 || threshold > count {
            fail(&env, VaultError::InvalidThreshold);
        }
        env.storage()
            .instance()
            .set(&DataKey::RootThreshold, &threshold);

        RootKeysChanged {
            vault: env.current_contract_address(),
            key_count: count,
            threshold,
            by_guardians: false,
        }
        .publish(&env);
    }

    // ------------------------------------------------------------------
    // Guardians, freeze and recovery
    // ------------------------------------------------------------------

    /// Replace the guardian key set. `threshold` guardians are needed to
    /// unfreeze or recover; any single guardian can freeze.
    pub fn set_guardians(env: Env, guardian_pks: Vec<Bytes>, threshold: u32, sigs: Vec<MlDsaSig>) {
        if guardian_pks.len() > MAX_GUARDIANS {
            fail(&env, VaultError::TooManyKeys);
        }
        let mut hashes = Vec::<BytesN<32>>::new(&env);
        let mut pks = Vec::<BytesN<1952>>::new(&env);
        for raw in guardian_pks.iter() {
            let pk = to_pk(&raw).unwrap_or_else(|e| fail(&env, e));
            let h = env.crypto().sha256(&Bytes::from(pk.clone())).to_bytes();
            if hashes.contains(&h) {
                fail(&env, VaultError::DuplicateKey);
            }
            hashes.push_back(h);
            pks.push_back(pk);
        }
        if (hashes.is_empty() && threshold != 0)
            || (!hashes.is_empty() && (threshold == 0 || threshold > hashes.len()))
        {
            fail(&env, VaultError::InvalidThreshold);
        }

        let digest = d_guardians(&env, &hashes, threshold);
        require_root(&env, &digest, &sigs).unwrap_or_else(|e| fail(&env, e));

        for (i, pk) in pks.iter().enumerate() {
            put_key(&env, &DataKey::GuardianKey(i as u32), &pk);
        }
        let s = env.storage().instance();
        s.set(&DataKey::GuardianHashes, &hashes);
        s.set(&DataKey::GuardianThreshold, &threshold);

        GuardiansSet {
            vault: env.current_contract_address(),
            guardian_count: hashes.len(),
            threshold,
        }
        .publish(&env);
    }

    /// Emergency freeze: one valid guardian signature halts every transfer.
    pub fn freeze(env: Env, sigs: Vec<MlDsaSig>) {
        let digest = d_bare(&env, "freeze");
        require_guardians(&env, &digest, &sigs, 1).unwrap_or_else(|e| fail(&env, e));
        set_frozen(&env, true);
    }

    /// Lift a freeze. Needs the guardian threshold.
    pub fn unfreeze(env: Env, sigs: Vec<MlDsaSig>) {
        if !st_frozen(&env) {
            fail(&env, VaultError::NotFrozen);
        }
        let digest = d_bare(&env, "unfreeze");
        let need = guardian_threshold(&env);
        require_guardians(&env, &digest, &sigs, need).unwrap_or_else(|e| fail(&env, e));
        set_frozen(&env, false);
    }

    /// Recovery: while the vault is frozen, the guardian threshold replaces the
    /// whole root key set with one new ML-DSA-65 key (1-of-1). The vault stays
    /// frozen until the guardians unfreeze it.
    pub fn guardian_recover(env: Env, new_root_pk: Bytes, sigs: Vec<MlDsaSig>) {
        if !st_frozen(&env) {
            fail(&env, VaultError::NotFrozen);
        }
        let pk = to_pk(&new_root_pk).unwrap_or_else(|e| fail(&env, e));
        let pk_hash = env.crypto().sha256(&Bytes::from(pk.clone())).to_bytes();
        let digest = d_hash(&env, "guardian_recover", &pk_hash);
        let need = guardian_threshold(&env);
        require_guardians(&env, &digest, &sigs, need).unwrap_or_else(|e| fail(&env, e));

        put_key(&env, &DataKey::RootKey(0), &pk);
        let s = env.storage().instance();
        s.set(&DataKey::RootHashes, &vec![&env, pk_hash]);
        s.set(&DataKey::RootThreshold, &1u32);

        RootKeysChanged {
            vault: env.current_contract_address(),
            key_count: 1,
            threshold: 1,
            by_guardians: true,
        }
        .publish(&env);
    }

    // ------------------------------------------------------------------
    // Passkey (secp256r1 / WebAuthn), Hybrid mode only
    // ------------------------------------------------------------------

    /// Register the SEC-1 uncompressed secp256r1 public key of a passkey.
    pub fn set_passkey(env: Env, pubkey: BytesN<65>, sigs: Vec<MlDsaSig>) {
        if st_locked(&env) {
            fail(&env, VaultError::QuantumLocked);
        }
        let h = env.crypto().sha256(&Bytes::from(pubkey.clone())).to_bytes();
        let digest = d_hash(&env, "set_passkey", &h);
        require_root(&env, &digest, &sigs).unwrap_or_else(|e| fail(&env, e));
        env.storage().instance().set(&DataKey::Passkey, &pubkey);
    }

    /// Transfer approved by the passkey. The WebAuthn challenge must be the
    /// base64url encoding of `passkey_transfer_digest(token, to, amount)`.
    pub fn execute_passkey_transfer(
        env: Env,
        token: Address,
        to: Address,
        amount: i128,
        assertion: WebAuthnSig,
    ) {
        if amount <= 0 {
            fail(&env, VaultError::InvalidAmount);
        }
        if st_frozen(&env) {
            fail(&env, VaultError::Frozen);
        }
        let digest = d_transfer(&env, "passkey_transfer", &token, &to, amount);
        verify_passkey(&env, &digest, &assertion).unwrap_or_else(|e| fail(&env, e));
        bump_nonce(&env);

        let vault = env.current_contract_address();
        token::Client::new(&env, &token).transfer(&vault, &to, &amount);
        PasskeyTransfer {
            vault,
            token,
            to,
            amount,
        }
        .publish(&env);
    }

    // ------------------------------------------------------------------
    // Delegated agents
    // ------------------------------------------------------------------

    /// Register a delegated agent and configure its spending policy.
    ///
    /// `valid_until` time-boxes the agent key (`0` = no expiry) and
    /// `categories` gives per-category budgets (empty = any category).
    /// Authorized by the root: pass no signatures to use the Ed25519 root
    /// (Hybrid mode only), or ML-DSA-65 signatures over `add_agent_digest`.
    pub fn add_agent(
        env: Env,
        agent: Address,
        daily_limit: i128,
        per_tx_limit: i128,
        allowlist: Vec<Address>,
        valid_until: u64,
        categories: Vec<CategoryBudget>,
        sigs: Vec<MlDsaSig>,
    ) -> PolicyState {
        if st_frozen(&env) {
            fail(&env, VaultError::Frozen);
        }
        let digest = d_add_agent(
            &env,
            &agent,
            daily_limit,
            per_tx_limit,
            &allowlist,
            valid_until,
            &categories,
        );
        require_root(&env, &digest, &sigs).unwrap_or_else(|e| fail(&env, e));

        let vault = env.current_contract_address();
        let args = vec![
            &env,
            vault.clone().into_val(&env),
            agent.clone().into_val(&env),
            daily_limit.into_val(&env),
            per_tx_limit.into_val(&env),
            allowlist.clone().into_val(&env),
            valid_until.into_val(&env),
            categories.into_val(&env),
        ];
        let state: PolicyState =
            invoke_policy(&env, "set_policy", args).unwrap_or_else(|e| fail(&env, e));

        let mut agents: Vec<Address> = env.storage().instance().get(&DataKey::Agents).unwrap();
        if !agents.contains(&agent) {
            if agents.len() >= MAX_AGENTS {
                fail(&env, VaultError::TooManyAgents);
            }
            agents.push_back(agent.clone());
            env.storage().instance().set(&DataKey::Agents, &agents);
        }
        env.storage()
            .instance()
            .extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);

        AgentAdded {
            vault,
            agent,
            daily_limit,
            per_tx_limit,
            allowlist_len: allowlist.len(),
            valid_until,
        }
        .publish(&env);

        state
    }

    /// Revoke a delegated agent (kill switch). Works while frozen.
    pub fn revoke_agent(env: Env, agent: Address, sigs: Vec<MlDsaSig>) {
        let digest = d_addr(&env, "revoke_agent", &agent);
        require_root(&env, &digest, &sigs).unwrap_or_else(|e| fail(&env, e));

        let vault = env.current_contract_address();
        let args = vec![
            &env,
            vault.clone().into_val(&env),
            agent.clone().into_val(&env),
        ];
        let _: () = invoke_policy(&env, "revoke_agent", args).unwrap_or_else(|e| fail(&env, e));

        AgentRevoked { vault, agent }.publish(&env);
    }

    /// Read a delegated agent's policy from the policy contract.
    pub fn get_agent_policy(env: Env, agent: Address) -> Option<PolicyState> {
        let policy: Address = env.storage().instance().get(&DataKey::Policy).unwrap();
        let args = vec![
            &env,
            env.current_contract_address().into_val(&env),
            agent.into_val(&env),
        ];
        let res = env.try_invoke_contract::<PolicyState, RemotePolicyError>(
            &policy,
            &Symbol::new(&env, "get_policy"),
            args,
        );
        match res {
            Ok(Ok(state)) => Some(state),
            _ => None,
        }
    }

    // ------------------------------------------------------------------
    // Treasury transfers
    // ------------------------------------------------------------------

    /// Execute a treasury transfer under root control.
    ///
    /// - no signatures: authorized by the Ed25519 root account. Reverts with
    ///   `QuantumLocked` once quantum lock is active.
    /// - signatures: ML-DSA-65 signatures from at least the root threshold of
    ///   distinct keys over `root_transfer_digest(token, to, amount)`.
    pub fn execute_root_transfer(
        env: Env,
        token: Address,
        to: Address,
        amount: i128,
        sigs: Vec<MlDsaSig>,
    ) {
        if amount <= 0 {
            fail(&env, VaultError::InvalidAmount);
        }
        if st_frozen(&env) {
            fail(&env, VaultError::Frozen);
        }

        let digest = d_transfer(&env, "root_transfer", &token, &to, amount);
        let signers = sigs.len();
        require_root(&env, &digest, &sigs).unwrap_or_else(|e| fail(&env, e));

        let vault = env.current_contract_address();
        token::Client::new(&env, &token).transfer(&vault, &to, &amount);

        RootTransfer {
            vault,
            token,
            to,
            amount,
            mldsa_signers: signers,
            quantum_locked: st_locked(&env),
        }
        .publish(&env);
    }

    /// Execute a delegated agent transfer in the `general` category. Requires
    /// `agent.require_auth()` and enforces the on-chain spending policy before
    /// moving funds. Returns the remaining daily allowance.
    pub fn execute_agent_transfer(
        env: Env,
        agent: Address,
        token: Address,
        to: Address,
        amount: i128,
    ) -> i128 {
        let category = String::from_str(&env, DEFAULT_CATEGORY);
        agent_spend(&env, &agent, &token, &to, amount, &category)
    }

    /// Execute a delegated agent payment for a paid resource (x402-style) and
    /// record its receipt hash on-chain in the same transaction. The receipt
    /// hash commits to the payment request the agent is answering; a hash can
    /// be recorded only once. Returns the remaining daily allowance.
    pub fn execute_agent_payment(
        env: Env,
        agent: Address,
        token: Address,
        to: Address,
        amount: i128,
        category: String,
        receipt_hash: BytesN<32>,
    ) -> i128 {
        let key = DataKey::Receipt(receipt_hash.clone());
        if env.storage().persistent().has(&key) {
            fail(&env, VaultError::ReceiptAlreadyRecorded);
        }
        let remaining = agent_spend(&env, &agent, &token, &to, amount, &category);

        let receipt = Receipt {
            agent: agent.clone(),
            token,
            to: to.clone(),
            amount,
            category: category.clone(),
            timestamp: env.ledger().timestamp(),
            ledger: env.ledger().sequence(),
        };
        env.storage().persistent().set(&key, &receipt);
        env.storage()
            .persistent()
            .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);

        PaymentReceipt {
            vault: env.current_contract_address(),
            agent,
            receipt_hash,
            to,
            amount,
            category,
        }
        .publish(&env);
        remaining
    }

    // ------------------------------------------------------------------
    // Release channel (staged / canary upgrades)
    // ------------------------------------------------------------------

    /// Point this vault at another executable reference entry owned by the
    /// factory (for example its canary channel). Only the factory may call it.
    pub fn set_channel(env: Env, tag: String) {
        let factory: Address = env.storage().instance().get(&DataKey::Factory).unwrap();
        factory.require_auth();

        env.storage().instance().set(&DataKey::Channel, &tag);
        ChannelChanged {
            vault: env.current_contract_address(),
            channel: tag.clone(),
        }
        .publish(&env);
        env.deployer()
            .update_current_contract(ContractExecutable::ExternalRef(ContractExecutableRef {
                owner: factory,
                tag,
            }));
    }
}

#[contractimpl]
impl CustomAccountInterface for BastioneVaultContract {
    type Signature = VaultSignature;
    type Error = VaultError;

    /// Smart-account authorization hook. Called by the host whenever the vault
    /// address is required to authorize a Stellar contract call.
    fn __check_auth(
        env: Env,
        signature_payload: Hash<32>,
        signatures: VaultSignature,
        _auth_contexts: Vec<Context>,
    ) -> Result<(), VaultError> {
        if st_frozen(&env) {
            return Err(VaultError::Frozen);
        }
        let payload = signature_payload.to_bytes();
        match signatures {
            VaultSignature::Ed25519(sig) => {
                if st_locked(&env) {
                    return Err(VaultError::QuantumLocked);
                }
                let pk: BytesN<32> = env
                    .storage()
                    .instance()
                    .get(&DataKey::Ed25519Pubkey)
                    .ok_or(VaultError::InvalidEd25519Root)?;
                env.crypto()
                    .ed25519_verify(&pk, &Bytes::from(payload), &sig);
                Ok(())
            }
            VaultSignature::MlDsa(sigs) => verify_set(
                &env,
                &payload,
                &sigs,
                root_hashes(&env).len(),
                root_threshold(&env),
                false,
            ),
            VaultSignature::Passkey(assertion) => verify_passkey(&env, &payload, &assertion),
        }
    }
}

// ----------------------------------------------------------------------
// State helpers
// ----------------------------------------------------------------------

fn fail(env: &Env, e: VaultError) -> ! {
    soroban_sdk::panic_with_error!(env, e)
}

fn st_locked(env: &Env) -> bool {
    env.storage()
        .instance()
        .get(&DataKey::QuantumLocked)
        .unwrap_or(false)
}

fn st_frozen(env: &Env) -> bool {
    env.storage()
        .instance()
        .get(&DataKey::Frozen)
        .unwrap_or(false)
}

fn set_frozen(env: &Env, value: bool) {
    env.storage().instance().set(&DataKey::Frozen, &value);
    FreezeChanged {
        vault: env.current_contract_address(),
        frozen: value,
        timestamp: env.ledger().timestamp(),
    }
    .publish(env);
}

fn st_nonce(env: &Env) -> u64 {
    env.storage().instance().get(&DataKey::Nonce).unwrap_or(0)
}

fn bump_nonce(env: &Env) {
    env.storage()
        .instance()
        .set(&DataKey::Nonce, &(st_nonce(env) + 1));
}

fn root_hashes(env: &Env) -> Vec<BytesN<32>> {
    env.storage().instance().get(&DataKey::RootHashes).unwrap()
}

fn root_threshold(env: &Env) -> u32 {
    env.storage()
        .instance()
        .get(&DataKey::RootThreshold)
        .unwrap_or(1)
}

fn guardian_hashes(env: &Env) -> Vec<BytesN<32>> {
    env.storage()
        .instance()
        .get(&DataKey::GuardianHashes)
        .unwrap_or_else(|| Vec::new(env))
}

fn guardian_threshold(env: &Env) -> u32 {
    env.storage()
        .instance()
        .get(&DataKey::GuardianThreshold)
        .unwrap_or(0)
}

fn to_pk(raw: &Bytes) -> Result<BytesN<1952>, VaultError> {
    BytesN::<1952>::try_from(raw).map_err(|_| VaultError::InvalidMldsaKeyLength)
}

fn put_key(env: &Env, key: &DataKey, pk: &BytesN<1952>) {
    env.storage().persistent().set(key, pk);
    env.storage()
        .persistent()
        .extend_ttl(key, TTL_THRESHOLD, TTL_EXTEND_TO);
}

// ----------------------------------------------------------------------
// Authorization
// ----------------------------------------------------------------------

/// Authorize a root action.
///
/// With signatures: verifies the ML-DSA-65 root threshold over `digest` and
/// consumes the nonce. Without: requires the Ed25519 root account (Hybrid
/// only).
fn require_root(env: &Env, digest: &BytesN<32>, sigs: &Vec<MlDsaSig>) -> Result<(), VaultError> {
    if sigs.is_empty() {
        if st_locked(env) {
            return Err(VaultError::QuantumLocked);
        }
        let root: Address = env
            .storage()
            .instance()
            .get(&DataKey::Ed25519Root)
            .ok_or(VaultError::InvalidEd25519Root)?;
        root.require_auth();
        return Ok(());
    }
    verify_set(
        env,
        digest,
        sigs,
        root_hashes(env).len(),
        root_threshold(env),
        false,
    )?;
    bump_nonce(env);
    Ok(())
}

/// Authorize a guardian action needing `need` distinct guardian signatures.
fn require_guardians(
    env: &Env,
    digest: &BytesN<32>,
    sigs: &Vec<MlDsaSig>,
    need: u32,
) -> Result<(), VaultError> {
    let count = guardian_hashes(env).len();
    if count == 0 || need == 0 {
        return Err(VaultError::NoGuardians);
    }
    verify_set(env, digest, sigs, count, need, true)?;
    bump_nonce(env);
    Ok(())
}

/// Verifies that `sigs` holds at least `need` valid signatures over `digest`
/// from distinct keys of one key set. Key indices must be strictly increasing,
/// which rules out counting one key twice. Every signature supplied must be
/// valid.
fn verify_set(
    env: &Env,
    digest: &BytesN<32>,
    sigs: &Vec<MlDsaSig>,
    key_count: u32,
    need: u32,
    guardians: bool,
) -> Result<(), VaultError> {
    if sigs.len() < need {
        return Err(VaultError::ThresholdNotMet);
    }
    let msg = Bytes::from(digest.clone());
    let mut prev: Option<u32> = None;
    for s in sigs.iter() {
        if s.key_index >= key_count {
            return Err(VaultError::UnknownKeyIndex);
        }
        if let Some(p) = prev {
            if s.key_index <= p {
                return Err(VaultError::SignaturesNotSorted);
            }
        }
        prev = Some(s.key_index);
        let key = if guardians {
            DataKey::GuardianKey(s.key_index)
        } else {
            DataKey::RootKey(s.key_index)
        };
        let pk: BytesN<1952> = env
            .storage()
            .persistent()
            .get(&key)
            .ok_or(VaultError::UnknownKeyIndex)?;
        if !verify_mldsa(env, &pk, &msg, &s.signature) {
            return Err(VaultError::InvalidMldsaSignature);
        }
    }
    Ok(())
}

/// Calls the configured verifier contract's `verify` entrypoint through
/// `try_invoke_contract`, converting a host trap (invalid signature) into
/// `false`.
fn verify_mldsa(env: &Env, pk: &BytesN<1952>, message: &Bytes, sig: &BytesN<3309>) -> bool {
    let verifier: Address = match env.storage().instance().get(&DataKey::Verifier) {
        Some(v) => v,
        None => return false,
    };
    let args = vec![
        env,
        message.clone().into_val(env),
        pk.clone().into_val(env),
        sig.clone().into_val(env),
    ];
    let res = env.try_invoke_contract::<bool, RemoteVerifierError>(
        &verifier,
        &Symbol::new(env, "verify"),
        args,
    );
    matches!(res, Ok(Ok(true)))
}

/// Verifies a WebAuthn assertion whose challenge is `challenge`.
///
/// Checks that `clientDataJSON` is a `webauthn.get` assertion carrying the
/// base64url challenge, that the authenticator reports user presence, and
/// that the secp256r1 signature covers `authenticatorData || sha256(clientDataJSON)`.
/// An invalid signature traps in the host. Quantum Lock disables the passkey.
fn verify_passkey(
    env: &Env,
    challenge: &BytesN<32>,
    assertion: &WebAuthnSig,
) -> Result<(), VaultError> {
    if st_locked(env) {
        return Err(VaultError::QuantumLocked);
    }
    let pk: BytesN<65> = env
        .storage()
        .instance()
        .get(&DataKey::Passkey)
        .ok_or(VaultError::NoPasskey)?;

    let prefix_len = WEBAUTHN_PREFIX.len() as u32;
    let cdj = &assertion.client_data_json;
    if cdj.len() < prefix_len + 44 || assertion.authenticator_data.len() < 37 {
        return Err(VaultError::InvalidWebAuthn);
    }
    let mut expected = Bytes::from_slice(env, WEBAUTHN_PREFIX);
    expected.append(&Bytes::from_slice(env, &base64url_32(&challenge.to_array())));
    expected.append(&Bytes::from_slice(env, b"\""));
    if cdj.slice(0..prefix_len + 44) != expected {
        return Err(VaultError::InvalidWebAuthn);
    }
    // Flags byte: bit 0 is "user present".
    if assertion.authenticator_data.get_unchecked(32) & 0x01 == 0 {
        return Err(VaultError::InvalidWebAuthn);
    }

    let mut signed = assertion.authenticator_data.clone();
    signed.append(&Bytes::from(env.crypto().sha256(cdj).to_bytes()));
    let digest = env.crypto().sha256(&signed);
    env.crypto()
        .secp256r1_verify(&pk, &digest, &assertion.signature);
    Ok(())
}

// ----------------------------------------------------------------------
// Agent spend and policy calls
// ----------------------------------------------------------------------

fn agent_spend(
    env: &Env,
    agent: &Address,
    token: &Address,
    to: &Address,
    amount: i128,
    category: &String,
) -> i128 {
    if amount <= 0 {
        fail(env, VaultError::InvalidAmount);
    }
    if st_frozen(env) {
        fail(env, VaultError::Frozen);
    }
    agent.require_auth();

    let vault = env.current_contract_address();
    let args = vec![
        env,
        vault.clone().into_val(env),
        agent.clone().into_val(env),
        to.clone().into_val(env),
        amount.into_val(env),
        category.clone().into_val(env),
    ];
    let remaining: i128 =
        invoke_policy(env, "enforce_spend", args).unwrap_or_else(|e| fail(env, e));

    token::Client::new(env, token).transfer(&vault, to, &amount);

    AgentTransfer {
        vault,
        agent: agent.clone(),
        token: token.clone(),
        to: to.clone(),
        amount,
        remaining,
    }
    .publish(env);
    remaining
}

fn invoke_policy<T>(env: &Env, func: &str, args: Vec<Val>) -> Result<T, VaultError>
where
    T: TryFromVal<Env, Val>,
{
    let policy: Address = env
        .storage()
        .instance()
        .get(&DataKey::Policy)
        .ok_or(VaultError::PolicyCallFailed)?;
    let res =
        env.try_invoke_contract::<T, RemotePolicyError>(&policy, &Symbol::new(env, func), args);
    match res {
        Ok(Ok(v)) => Ok(v),
        Err(Ok(e)) => Err(map_policy_error(e)),
        _ => Err(VaultError::PolicyCallFailed),
    }
}

fn map_policy_error(e: RemotePolicyError) -> VaultError {
    match e {
        RemotePolicyError::PolicyNotFound => VaultError::PolicyNotFound,
        RemotePolicyError::AgentRevoked => VaultError::AgentRevoked,
        RemotePolicyError::ExceedsPerTxLimit => VaultError::ExceedsPerTxLimit,
        RemotePolicyError::ExceedsDailyLimit => VaultError::ExceedsDailyLimit,
        RemotePolicyError::RecipientNotAllowed => VaultError::RecipientNotAllowed,
        RemotePolicyError::InvalidAmount => VaultError::PolicyInvalidAmount,
        RemotePolicyError::InvalidLimit => VaultError::InvalidLimit,
        RemotePolicyError::AllowlistTooLarge => VaultError::AllowlistTooLarge,
        RemotePolicyError::SessionExpired => VaultError::SessionExpired,
        RemotePolicyError::CategoryNotAllowed => VaultError::CategoryNotAllowed,
        RemotePolicyError::ExceedsCategoryBudget => VaultError::ExceedsCategoryBudget,
        RemotePolicyError::InvalidExpiry => VaultError::InvalidExpiry,
        RemotePolicyError::TooManyCategories => VaultError::TooManyCategories,
    }
}

// ----------------------------------------------------------------------
// Digest construction
// ----------------------------------------------------------------------

const SEP: &[u8] = b"|";

fn d_start(env: &Env, action: &str) -> Bytes {
    let mut buf = Bytes::from_slice(env, b"bastione:v1|");
    buf.append(&Bytes::from_slice(env, action.as_bytes()));
    buf.append(&Bytes::from_slice(env, SEP));
    buf.append(&env.current_contract_address().to_string().to_bytes());
    buf
}

fn d_push(env: &Env, buf: &mut Bytes, part: &Bytes) {
    buf.append(&Bytes::from_slice(env, SEP));
    buf.append(part);
}

fn d_finish(env: &Env, mut buf: Bytes) -> BytesN<32> {
    let n = dec(env, st_nonce(env) as i128);
    d_push(env, &mut buf, &n);
    env.crypto().sha256(&buf).to_bytes()
}

fn d_bare(env: &Env, action: &str) -> BytesN<32> {
    d_finish(env, d_start(env, action))
}

fn d_num(env: &Env, action: &str, value: i128) -> BytesN<32> {
    let mut buf = d_start(env, action);
    d_push(env, &mut buf, &dec(env, value));
    d_finish(env, buf)
}

fn d_addr(env: &Env, action: &str, addr: &Address) -> BytesN<32> {
    let mut buf = d_start(env, action);
    d_push(env, &mut buf, &addr.to_string().to_bytes());
    d_finish(env, buf)
}

fn d_hash(env: &Env, action: &str, hash: &BytesN<32>) -> BytesN<32> {
    let mut buf = d_start(env, action);
    d_push(env, &mut buf, &hex(env, hash));
    d_finish(env, buf)
}

fn d_transfer(env: &Env, action: &str, token: &Address, to: &Address, amount: i128) -> BytesN<32> {
    let mut buf = d_start(env, action);
    d_push(env, &mut buf, &token.to_string().to_bytes());
    d_push(env, &mut buf, &to.to_string().to_bytes());
    d_push(env, &mut buf, &dec(env, amount));
    d_finish(env, buf)
}

fn d_guardians(env: &Env, hashes: &Vec<BytesN<32>>, threshold: u32) -> BytesN<32> {
    let mut buf = d_start(env, "set_guardians");
    let mut list = Bytes::new(env);
    for (i, h) in hashes.iter().enumerate() {
        if i > 0 {
            list.append(&Bytes::from_slice(env, b","));
        }
        list.append(&hex(env, &h));
    }
    d_push(env, &mut buf, &list);
    d_push(env, &mut buf, &dec(env, threshold as i128));
    d_finish(env, buf)
}

fn d_add_agent(
    env: &Env,
    agent: &Address,
    daily_limit: i128,
    per_tx_limit: i128,
    allowlist: &Vec<Address>,
    valid_until: u64,
    categories: &Vec<CategoryBudget>,
) -> BytesN<32> {
    let mut buf = d_start(env, "add_agent");
    d_push(env, &mut buf, &agent.to_string().to_bytes());
    d_push(env, &mut buf, &dec(env, daily_limit));
    d_push(env, &mut buf, &dec(env, per_tx_limit));

    let mut list = Bytes::new(env);
    for (i, a) in allowlist.iter().enumerate() {
        if i > 0 {
            list.append(&Bytes::from_slice(env, b","));
        }
        list.append(&a.to_string().to_bytes());
    }
    d_push(env, &mut buf, &list);
    d_push(env, &mut buf, &dec(env, valid_until as i128));

    let mut cats = Bytes::new(env);
    for (i, c) in categories.iter().enumerate() {
        if i > 0 {
            cats.append(&Bytes::from_slice(env, b","));
        }
        cats.append(&c.name.to_bytes());
        cats.append(&Bytes::from_slice(env, b":"));
        cats.append(&dec(env, c.limit));
    }
    d_push(env, &mut buf, &cats);
    d_finish(env, buf)
}

/// Decimal encoding of an `i128` as UTF-8 bytes.
fn dec(env: &Env, value: i128) -> Bytes {
    if value == 0 {
        return Bytes::from_slice(env, b"0");
    }
    let negative = value < 0;
    let mut v: u128 = value.unsigned_abs();
    let mut buf = [0u8; 40];
    let mut i = buf.len();
    while v > 0 {
        i -= 1;
        buf[i] = b'0' + (v % 10) as u8;
        v /= 10;
    }
    if negative {
        i -= 1;
        buf[i] = b'-';
    }
    Bytes::from_slice(env, &buf[i..])
}

/// Lowercase hex encoding of 32 bytes.
fn hex(env: &Env, value: &BytesN<32>) -> Bytes {
    const DIGITS: &[u8; 16] = b"0123456789abcdef";
    let raw = value.to_array();
    let mut out = [0u8; 64];
    for (i, b) in raw.iter().enumerate() {
        out[i * 2] = DIGITS[(b >> 4) as usize];
        out[i * 2 + 1] = DIGITS[(b & 0x0f) as usize];
    }
    Bytes::from_slice(env, &out)
}

/// Unpadded base64url encoding of 32 bytes (43 characters).
fn base64url_32(input: &[u8; 32]) -> [u8; 43] {
    const ALPHABET: &[u8; 64] =
        b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    let mut out = [0u8; 43];
    let mut o = 0;
    let mut i = 0;
    while i + 3 <= 30 {
        let n = ((input[i] as u32) << 16) | ((input[i + 1] as u32) << 8) | input[i + 2] as u32;
        out[o] = ALPHABET[(n >> 18) as usize & 63];
        out[o + 1] = ALPHABET[(n >> 12) as usize & 63];
        out[o + 2] = ALPHABET[(n >> 6) as usize & 63];
        out[o + 3] = ALPHABET[n as usize & 63];
        o += 4;
        i += 3;
    }
    // Two bytes left over: three characters, no padding.
    let n = ((input[30] as u32) << 16) | ((input[31] as u32) << 8);
    out[o] = ALPHABET[(n >> 18) as usize & 63];
    out[o + 1] = ALPHABET[(n >> 12) as usize & 63];
    out[o + 2] = ALPHABET[(n >> 6) as usize & 63];
    out
}

#[cfg(test)]
mod test;
