#![cfg(test)]

extern crate std;
use std::vec::Vec as StdVec;

use crate::{
    BastioneVaultContract, BastioneVaultContractClient, CategoryBudget, MlDsaSig, VaultError,
    VaultSignature, WebAuthnSig,
};
use bastione_mldsa_verifier::MldsaVerifierContract;
use bastione_policy::BastionePolicyContract;
use ed25519_dalek::Signer as _;
use ml_dsa::{MlDsa65, SigningKey};
use sha2::{Digest, Sha256};
use soroban_sdk::address_payload::AddressPayload;
use soroban_sdk::testutils::{Address as _, Ledger};
use soroban_sdk::{token, Address, Bytes, BytesN, Env, IntoVal, String, Vec};

const DAILY: i128 = 100;
const PER_TX: i128 = 30;

type MlKey = SigningKey<MlDsa65>;

fn err(e: Result<soroban_sdk::Error, soroban_sdk::InvokeError>) -> VaultError {
    VaultError::try_from(e.unwrap()).unwrap()
}

struct Fixture {
    env: Env,
    vault: Address,
    client: BastioneVaultContractClient<'static>,
    token: Address,
    root: Address,
    ed_sk: ed25519_dalek::SigningKey,
    agent: Address,
    merchant: Address,
    k0: MlKey,
}

fn key(seed: u8) -> MlKey {
    MlKey::from_seed(&[seed; 32].into())
}

fn pk_raw(sk: &MlKey) -> StdVec<u8> {
    sk.expanded_key().verifying_key().encode().as_slice().to_vec()
}

fn pk(env: &Env, sk: &MlKey) -> Bytes {
    Bytes::from_slice(env, &pk_raw(sk))
}

fn pk_hash(env: &Env, sk: &MlKey) -> BytesN<32> {
    env.crypto().sha256(&pk(env, sk)).to_bytes()
}

fn sign(env: &Env, sk: &MlKey, index: u32, digest: &BytesN<32>) -> MlDsaSig {
    let raw = sk
        .expanded_key()
        .sign_deterministic(&digest.to_array(), &[])
        .unwrap()
        .encode()
        .as_slice()
        .to_vec();
    let mut arr = [0u8; 3309];
    arr.copy_from_slice(&raw);
    MlDsaSig {
        key_index: index,
        signature: BytesN::from_array(env, &arr),
    }
}

/// Signatures over `digest` from `(index, key)` pairs, in the order given.
fn sigs(env: &Env, digest: &BytesN<32>, signers: &[(u32, &MlKey)]) -> Vec<MlDsaSig> {
    let mut v = Vec::new(env);
    for (i, k) in signers {
        v.push_back(sign(env, k, *i, digest));
    }
    v
}

fn none(env: &Env) -> Vec<MlDsaSig> {
    Vec::new(env)
}

fn s(env: &Env, v: &str) -> String {
    String::from_str(env, v)
}

fn setup() -> Fixture {
    let env = Env::default();
    env.mock_all_auths();
    let verifier = env.register(MldsaVerifierContract, ());
    let policy = env.register(BastionePolicyContract, ());

    let ed_sk = ed25519_dalek::SigningKey::from_bytes(&[9u8; 32]);
    let root = AddressPayload::AccountIdPublicKeyEd25519(BytesN::from_array(
        &env,
        &ed_sk.verifying_key().to_bytes(),
    ))
    .to_address(&env);

    let k0 = key(1);
    let factory = Address::generate(&env);
    let vault = env.register(
        BastioneVaultContract,
        (factory, verifier, policy, root.clone(), pk(&env, &k0)),
    );
    let client = BastioneVaultContractClient::new(&env, &vault);

    let sac = env.register_stellar_asset_contract_v2(Address::generate(&env));
    let token = sac.address();
    token::StellarAssetClient::new(&env, &token).mint(&vault, &1_000);

    Fixture {
        agent: Address::generate(&env),
        merchant: Address::generate(&env),
        env,
        vault,
        client,
        token,
        root,
        ed_sk,
        k0,
    }
}

fn allow(f: &Fixture) -> Vec<Address> {
    let mut v = Vec::new(&f.env);
    v.push_back(f.merchant.clone());
    v
}

fn add_default_agent(f: &Fixture) {
    f.client.add_agent(
        &f.agent,
        &DAILY,
        &PER_TX,
        &allow(f),
        &0,
        &Vec::new(&f.env),
        &none(&f.env),
    );
}

fn balance(f: &Fixture, who: &Address) -> i128 {
    token::Client::new(&f.env, &f.token).balance(who)
}

// ---------------------------------------------------------------------
// Basics
// ---------------------------------------------------------------------

#[test]
fn constructor_sets_hybrid_one_of_one_status() {
    let f = setup();
    let st = f.client.get_status();
    assert_eq!(st.version, 1);
    assert!(!st.quantum_locked);
    assert!(!st.frozen);
    assert_eq!(st.quantum_locked_at, None);
    assert_eq!(st.ed25519_root, f.root);
    assert_eq!(st.nonce, 0);
    assert_eq!(st.agent_count, 0);
    assert_eq!(st.root_key_count, 1);
    assert_eq!(st.root_threshold, 1);
    assert_eq!(st.guardian_count, 0);
    assert!(!st.has_passkey);
    assert_eq!(st.channel, s(&f.env, "bastione-vault"));
    assert_eq!(st.mldsa_pk_hash, pk_hash(&f.env, &f.k0));
    assert_eq!(f.client.mldsa_pk_hash(), pk_hash(&f.env, &f.k0));
    assert_eq!(f.client.get_root_key_hashes().len(), 1);
}

#[test]
#[should_panic]
fn constructor_rejects_bad_mldsa_key_length() {
    let env = Env::default();
    let verifier = env.register(MldsaVerifierContract, ());
    let policy = env.register(BastionePolicyContract, ());
    let root = AddressPayload::AccountIdPublicKeyEd25519(BytesN::from_array(&env, &[3u8; 32]))
        .to_address(&env);
    env.register(
        BastioneVaultContract,
        (
            Address::generate(&env),
            verifier,
            policy,
            root,
            Bytes::from_slice(&env, &[1u8; 10]),
        ),
    );
}

// ---------------------------------------------------------------------
// Delegated agents
// ---------------------------------------------------------------------

#[test]
fn agent_transfer_enforces_policy() {
    let f = setup();
    add_default_agent(&f);
    assert_eq!(f.client.get_agents().len(), 1);
    assert!(f.client.get_agent_policy(&f.agent).unwrap().active);

    let t = |amount: i128| {
        f.client
            .execute_agent_transfer(&f.agent, &f.token, &f.merchant, &amount)
    };
    assert_eq!(t(25), 75);
    assert_eq!(t(25), 50);
    assert_eq!(t(25), 25);
    assert_eq!(
        err(f
            .client
            .try_execute_agent_transfer(&f.agent, &f.token, &f.merchant, &30)
            .unwrap_err()),
        VaultError::ExceedsDailyLimit
    );
    assert_eq!(
        err(f
            .client
            .try_execute_agent_transfer(&f.agent, &f.token, &f.merchant, &31)
            .unwrap_err()),
        VaultError::ExceedsPerTxLimit
    );
    let stranger = Address::generate(&f.env);
    assert_eq!(
        err(f
            .client
            .try_execute_agent_transfer(&f.agent, &f.token, &stranger, &10)
            .unwrap_err()),
        VaultError::RecipientNotAllowed
    );
    assert_eq!(
        err(f
            .client
            .try_execute_agent_transfer(&f.agent, &f.token, &f.merchant, &-5)
            .unwrap_err()),
        VaultError::InvalidAmount
    );
    assert_eq!(balance(&f, &f.merchant), 75);
}

#[test]
fn agent_transfer_requires_agent_auth() {
    let f = setup();
    add_default_agent(&f);
    f.env.set_auths(&[]);
    assert!(f
        .client
        .try_execute_agent_transfer(&f.agent, &f.token, &f.merchant, &10)
        .is_err());
}

#[test]
fn revoke_agent_blocks_further_transfers() {
    let f = setup();
    add_default_agent(&f);
    f.client.revoke_agent(&f.agent, &none(&f.env));
    assert_eq!(
        err(f
            .client
            .try_execute_agent_transfer(&f.agent, &f.token, &f.merchant, &10)
            .unwrap_err()),
        VaultError::AgentRevoked
    );
}

#[test]
fn session_key_expiry_and_category_budgets() {
    let f = setup();
    f.env.ledger().with_mut(|l| l.timestamp = 1_000);

    let mut cats = Vec::new(&f.env);
    cats.push_back(CategoryBudget {
        name: s(&f.env, "api"),
        limit: 40,
        spent: 0,
    });
    // Session valid for one hour, "api" category only.
    let state = f.client.add_agent(
        &f.agent,
        &DAILY,
        &PER_TX,
        &allow(&f),
        &4_600,
        &cats,
        &none(&f.env),
    );
    assert_eq!(state.valid_until, 4_600);
    assert_eq!(state.categories.len(), 1);

    let pay = |amount: i128, category: &str, receipt: u8| {
        f.client.try_execute_agent_payment(
            &f.agent,
            &f.token,
            &f.merchant,
            &amount,
            &s(&f.env, category),
            &BytesN::from_array(&f.env, &[receipt; 32]),
        )
    };

    assert_eq!(pay(30, "api", 1).unwrap().unwrap(), 70);
    // The plain transfer uses the "general" category, which is not listed.
    assert_eq!(
        err(f
            .client
            .try_execute_agent_transfer(&f.agent, &f.token, &f.merchant, &5)
            .unwrap_err()),
        VaultError::CategoryNotAllowed
    );
    // 30 + 20 would exceed the 40 "api" budget.
    assert_eq!(
        err(pay(20, "api", 2).unwrap_err()),
        VaultError::ExceedsCategoryBudget
    );
    assert_eq!(pay(10, "api", 2).unwrap().unwrap(), 60);

    // After the session expires the same key is refused.
    f.env.ledger().with_mut(|l| l.timestamp = 4_600);
    assert_eq!(
        err(pay(1, "api", 3).unwrap_err()),
        VaultError::SessionExpired
    );
    assert_eq!(balance(&f, &f.merchant), 40);
}

#[test]
fn agent_payment_records_a_receipt_once() {
    let f = setup();
    add_default_agent(&f);
    f.env.ledger().with_mut(|l| l.timestamp = 7_777);
    let receipt = BytesN::from_array(&f.env, &[0xab; 32]);
    let general = s(&f.env, "general");

    assert_eq!(f.client.get_receipt(&receipt), None);
    let remaining = f.client.execute_agent_payment(
        &f.agent,
        &f.token,
        &f.merchant,
        &12,
        &general,
        &receipt,
    );
    assert_eq!(remaining, 88);

    let r = f.client.get_receipt(&receipt).unwrap();
    assert_eq!(r.agent, f.agent);
    assert_eq!(r.to, f.merchant);
    assert_eq!(r.token, f.token);
    assert_eq!(r.amount, 12);
    assert_eq!(r.category, general);
    assert_eq!(r.timestamp, 7_777);

    // The same receipt cannot be paid twice, and no second transfer happens.
    assert_eq!(
        err(f
            .client
            .try_execute_agent_payment(
                &f.agent,
                &f.token,
                &f.merchant,
                &12,
                &general,
                &receipt
            )
            .unwrap_err()),
        VaultError::ReceiptAlreadyRecorded
    );
    assert_eq!(balance(&f, &f.merchant), 12);

    // A payment the policy refuses records no receipt.
    let other = BytesN::from_array(&f.env, &[0xcd; 32]);
    assert_eq!(
        err(f
            .client
            .try_execute_agent_payment(&f.agent, &f.token, &f.merchant, &31, &general, &other)
            .unwrap_err()),
        VaultError::ExceedsPerTxLimit
    );
    assert_eq!(f.client.get_receipt(&other), None);
}

// ---------------------------------------------------------------------
// Quantum Lock and ML-DSA root
// ---------------------------------------------------------------------

#[test]
fn quantum_lock_revokes_ed25519_and_enables_mldsa() {
    let f = setup();
    f.client
        .execute_root_transfer(&f.token, &f.merchant, &40, &none(&f.env));
    assert_eq!(balance(&f, &f.merchant), 40);

    let st = f.client.quantum_lock();
    assert!(st.quantum_locked);
    assert!(st.quantum_locked_at.is_some());
    assert_eq!(
        err(f.client.try_quantum_lock().unwrap_err()),
        VaultError::AlreadyQuantumLocked
    );
    assert_eq!(
        err(f
            .client
            .try_execute_root_transfer(&f.token, &f.merchant, &40, &none(&f.env))
            .unwrap_err()),
        VaultError::QuantumLocked
    );
    assert_eq!(
        err(f
            .client
            .try_add_agent(
                &f.agent,
                &DAILY,
                &PER_TX,
                &allow(&f),
                &0,
                &Vec::new(&f.env),
                &none(&f.env)
            )
            .unwrap_err()),
        VaultError::QuantumLocked
    );

    let digest = f.client.root_transfer_digest(&f.token, &f.merchant, &40);
    let good = sigs(&f.env, &digest, &[(0, &f.k0)]);
    f.client
        .execute_root_transfer(&f.token, &f.merchant, &40, &good);
    assert_eq!(balance(&f, &f.merchant), 80);
    assert_eq!(f.client.nonce(), 1);

    // Replaying the same signature (stale nonce) is rejected.
    assert_eq!(
        err(f
            .client
            .try_execute_root_transfer(&f.token, &f.merchant, &40, &good)
            .unwrap_err()),
        VaultError::InvalidMldsaSignature
    );
}

#[test]
fn mldsa_path_rejects_tampering_and_wrong_key() {
    let f = setup();
    let digest = f.client.root_transfer_digest(&f.token, &f.merchant, &10);

    // Signed for 10, submitted for 20.
    assert_eq!(
        err(f
            .client
            .try_execute_root_transfer(
                &f.token,
                &f.merchant,
                &20,
                &sigs(&f.env, &digest, &[(0, &f.k0)])
            )
            .unwrap_err()),
        VaultError::InvalidMldsaSignature
    );
    // Signed by a key the vault does not hold.
    assert_eq!(
        err(f
            .client
            .try_execute_root_transfer(
                &f.token,
                &f.merchant,
                &10,
                &sigs(&f.env, &digest, &[(0, &key(42))])
            )
            .unwrap_err()),
        VaultError::InvalidMldsaSignature
    );
    assert_eq!(f.client.nonce(), 0);

    f.client.execute_root_transfer(
        &f.token,
        &f.merchant,
        &10,
        &sigs(&f.env, &digest, &[(0, &f.k0)]),
    );
    assert_eq!(f.client.nonce(), 1);
    assert_eq!(balance(&f, &f.merchant), 10);
}

#[test]
fn mldsa_signed_admin_actions_work_after_lock() {
    let f = setup();
    f.client.quantum_lock();
    let cats = Vec::new(&f.env);

    let d = f
        .client
        .add_agent_digest(&f.agent, &DAILY, &PER_TX, &allow(&f), &0, &cats);
    let state = f.client.add_agent(
        &f.agent,
        &DAILY,
        &PER_TX,
        &allow(&f),
        &0,
        &cats,
        &sigs(&f.env, &d, &[(0, &f.k0)]),
    );
    assert_eq!(state.daily_limit, DAILY);
    assert_eq!(f.client.nonce(), 1);

    let d = f.client.revoke_agent_digest(&f.agent);
    f.client
        .revoke_agent(&f.agent, &sigs(&f.env, &d, &[(0, &f.k0)]));
    assert!(!f.client.get_agent_policy(&f.agent).unwrap().active);
    assert_eq!(f.client.nonce(), 2);
}

#[test]
fn two_of_three_threshold_root() {
    let f = setup();
    let k1 = key(11);
    let k2 = key(12);

    // Add two more keys (Ed25519 root, Hybrid mode) and raise the threshold.
    assert_eq!(f.client.add_root_key(&pk(&f.env, &k1), &none(&f.env)), 1);
    assert_eq!(f.client.add_root_key(&pk(&f.env, &k2), &none(&f.env)), 2);
    assert_eq!(
        err(f
            .client
            .try_add_root_key(&pk(&f.env, &k1), &none(&f.env))
            .unwrap_err()),
        VaultError::DuplicateKey
    );
    assert_eq!(
        err(f
            .client
            .try_set_root_threshold(&4, &none(&f.env))
            .unwrap_err()),
        VaultError::InvalidThreshold
    );
    f.client.set_root_threshold(&2, &none(&f.env));
    f.client.quantum_lock();

    let st = f.client.get_status();
    assert_eq!((st.root_key_count, st.root_threshold), (3, 2));
    assert_eq!(f.client.get_root_key_hashes().get(2).unwrap(), pk_hash(&f.env, &k2));

    let digest = f.client.root_transfer_digest(&f.token, &f.merchant, &50);
    let send = |s: &Vec<MlDsaSig>| {
        f.client
            .try_execute_root_transfer(&f.token, &f.merchant, &50, s)
    };

    // One signature is not enough.
    assert_eq!(
        err(send(&sigs(&f.env, &digest, &[(0, &f.k0)])).unwrap_err()),
        VaultError::ThresholdNotMet
    );
    // The same key twice does not count as two signers.
    assert_eq!(
        err(send(&sigs(&f.env, &digest, &[(0, &f.k0), (0, &f.k0)])).unwrap_err()),
        VaultError::SignaturesNotSorted
    );
    // Indices must be increasing.
    assert_eq!(
        err(send(&sigs(&f.env, &digest, &[(2, &k2), (0, &f.k0)])).unwrap_err()),
        VaultError::SignaturesNotSorted
    );
    // An index the vault does not have.
    assert_eq!(
        err(send(&sigs(&f.env, &digest, &[(0, &f.k0), (3, &k1)])).unwrap_err()),
        VaultError::UnknownKeyIndex
    );
    // A signature attributed to the wrong key index.
    assert_eq!(
        err(send(&sigs(&f.env, &digest, &[(0, &f.k0), (1, &k2)])).unwrap_err()),
        VaultError::InvalidMldsaSignature
    );
    assert_eq!(balance(&f, &f.merchant), 0);
    assert_eq!(f.client.nonce(), 0);

    // Keys 0 and 2 together meet the 2-of-3 threshold.
    send(&sigs(&f.env, &digest, &[(0, &f.k0), (2, &k2)]))
        .unwrap()
        .unwrap();
    assert_eq!(balance(&f, &f.merchant), 50);
    assert_eq!(f.client.nonce(), 1);

    // Lowering the threshold after lock needs the current threshold.
    let d = f.client.set_root_threshold_digest(&1);
    assert_eq!(
        err(f
            .client
            .try_set_root_threshold(&1, &sigs(&f.env, &d, &[(1, &k1)]))
            .unwrap_err()),
        VaultError::ThresholdNotMet
    );
    f.client
        .set_root_threshold(&1, &sigs(&f.env, &d, &[(1, &k1), (2, &k2)]));
    assert_eq!(f.client.get_status().root_threshold, 1);
}

// ---------------------------------------------------------------------
// Guardians, freeze, recovery
// ---------------------------------------------------------------------

#[test]
fn guardians_freeze_and_recover_after_quantum_lock() {
    let f = setup();
    add_default_agent(&f);
    let g0 = key(21);
    let g1 = key(22);
    let g2 = key(23);

    // No guardians yet: nobody can freeze.
    let d = f.client.freeze_digest();
    assert_eq!(
        err(f
            .client
            .try_freeze(&sigs(&f.env, &d, &[(0, &g0)]))
            .unwrap_err()),
        VaultError::NoGuardians
    );

    let mut gpks = Vec::new(&f.env);
    for g in [&g0, &g1, &g2] {
        gpks.push_back(pk(&f.env, g));
    }
    assert_eq!(
        err(f
            .client
            .try_set_guardians(&gpks, &4, &none(&f.env))
            .unwrap_err()),
        VaultError::InvalidThreshold
    );
    f.client.set_guardians(&gpks, &2, &none(&f.env));
    f.client.quantum_lock();
    let st = f.client.get_status();
    assert_eq!((st.guardian_count, st.guardian_threshold), (3, 2));
    assert_eq!(f.client.get_guardian_hashes().get(1).unwrap(), pk_hash(&f.env, &g1));

    // A root key is not a guardian.
    let d = f.client.freeze_digest();
    assert_eq!(
        err(f
            .client
            .try_freeze(&sigs(&f.env, &d, &[(0, &f.k0)]))
            .unwrap_err()),
        VaultError::InvalidMldsaSignature
    );
    // One guardian is enough to freeze.
    f.client.freeze(&sigs(&f.env, &d, &[(1, &g1)]));
    assert!(f.client.is_frozen());

    // Everything that moves funds is halted.
    let rd = f.client.root_transfer_digest(&f.token, &f.merchant, &10);
    assert_eq!(
        err(f
            .client
            .try_execute_root_transfer(
                &f.token,
                &f.merchant,
                &10,
                &sigs(&f.env, &rd, &[(0, &f.k0)])
            )
            .unwrap_err()),
        VaultError::Frozen
    );
    assert_eq!(
        err(f
            .client
            .try_execute_agent_transfer(&f.agent, &f.token, &f.merchant, &10)
            .unwrap_err()),
        VaultError::Frozen
    );
    assert_eq!(balance(&f, &f.merchant), 0);

    // One guardian cannot unfreeze or recover; the threshold is 2.
    let d = f.client.unfreeze_digest();
    assert_eq!(
        err(f
            .client
            .try_unfreeze(&sigs(&f.env, &d, &[(0, &g0)]))
            .unwrap_err()),
        VaultError::ThresholdNotMet
    );

    // Recovery: guardians install a fresh root key while frozen.
    let new_root = key(77);
    let d = f
        .client
        .guardian_recover_digest(&pk_hash(&f.env, &new_root));
    f.client.guardian_recover(
        &pk(&f.env, &new_root),
        &sigs(&f.env, &d, &[(0, &g0), (2, &g2)]),
    );
    let st = f.client.get_status();
    assert_eq!((st.root_key_count, st.root_threshold), (1, 1));
    assert_eq!(st.mldsa_pk_hash, pk_hash(&f.env, &new_root));
    assert!(st.frozen);

    let d = f.client.unfreeze_digest();
    f.client
        .unfreeze(&sigs(&f.env, &d, &[(0, &g0), (1, &g1)]));
    assert!(!f.client.is_frozen());
    assert_eq!(
        err(f
            .client
            .try_unfreeze(&sigs(&f.env, &d, &[(0, &g0), (1, &g1)]))
            .unwrap_err()),
        VaultError::NotFrozen
    );

    // The old root key no longer controls the vault; the new one does.
    let rd = f.client.root_transfer_digest(&f.token, &f.merchant, &10);
    assert_eq!(
        err(f
            .client
            .try_execute_root_transfer(
                &f.token,
                &f.merchant,
                &10,
                &sigs(&f.env, &rd, &[(0, &f.k0)])
            )
            .unwrap_err()),
        VaultError::InvalidMldsaSignature
    );
    f.client.execute_root_transfer(
        &f.token,
        &f.merchant,
        &10,
        &sigs(&f.env, &rd, &[(0, &new_root)]),
    );
    assert_eq!(balance(&f, &f.merchant), 10);
}

#[test]
fn recovery_requires_a_frozen_vault() {
    let f = setup();
    let g0 = key(31);
    let mut gpks = Vec::new(&f.env);
    gpks.push_back(pk(&f.env, &g0));
    f.client.set_guardians(&gpks, &1, &none(&f.env));

    let new_root = key(78);
    let d = f
        .client
        .guardian_recover_digest(&pk_hash(&f.env, &new_root));
    assert_eq!(
        err(f
            .client
            .try_guardian_recover(&pk(&f.env, &new_root), &sigs(&f.env, &d, &[(0, &g0)]))
            .unwrap_err()),
        VaultError::NotFrozen
    );
}

// ---------------------------------------------------------------------
// Passkey (WebAuthn / secp256r1)
// ---------------------------------------------------------------------

fn b64url(bytes: &[u8]) -> std::string::String {
    const A: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    let mut out = std::string::String::new();
    for chunk in bytes.chunks(3) {
        let b = [chunk[0], *chunk.get(1).unwrap_or(&0), *chunk.get(2).unwrap_or(&0)];
        let n = ((b[0] as u32) << 16) | ((b[1] as u32) << 8) | b[2] as u32;
        out.push(A[(n >> 18) as usize & 63] as char);
        out.push(A[(n >> 12) as usize & 63] as char);
        if chunk.len() > 1 {
            out.push(A[(n >> 6) as usize & 63] as char);
        }
        if chunk.len() > 2 {
            out.push(A[n as usize & 63] as char);
        }
    }
    out
}

fn passkey() -> p256::ecdsa::SigningKey {
    p256::ecdsa::SigningKey::from_slice(&[7u8; 32]).unwrap()
}

fn passkey_pub(env: &Env, sk: &p256::ecdsa::SigningKey) -> BytesN<65> {
    let point = sk.verifying_key().to_encoded_point(false);
    let mut arr = [0u8; 65];
    arr.copy_from_slice(point.as_bytes());
    BytesN::from_array(env, &arr)
}

/// Builds the assertion a browser authenticator would return for `challenge`.
fn assertion(
    env: &Env,
    sk: &p256::ecdsa::SigningKey,
    challenge: &[u8; 32],
    flags: u8,
) -> WebAuthnSig {
    let cdj = std::format!(
        "{{\"type\":\"webauthn.get\",\"challenge\":\"{}\",\"origin\":\"http://localhost:5173\",\"crossOrigin\":false}}",
        b64url(challenge)
    );
    let mut auth_data = StdVec::new();
    auth_data.extend_from_slice(&Sha256::digest(b"localhost"));
    auth_data.push(flags);
    auth_data.extend_from_slice(&[0, 0, 0, 1]);

    let mut signed = auth_data.clone();
    signed.extend_from_slice(&Sha256::digest(cdj.as_bytes()));
    let sig: p256::ecdsa::Signature = sk.sign(&signed);
    let sig = sig.normalize_s().unwrap_or(sig);
    let mut raw = [0u8; 64];
    raw.copy_from_slice(&sig.to_bytes());

    WebAuthnSig {
        authenticator_data: Bytes::from_slice(env, &auth_data),
        client_data_json: Bytes::from_slice(env, cdj.as_bytes()),
        signature: BytesN::from_array(env, &raw),
    }
}

#[test]
fn passkey_approves_transfers_in_hybrid_mode_only() {
    let f = setup();
    let sk = passkey();

    // No passkey registered yet.
    let d = f.client.passkey_transfer_digest(&f.token, &f.merchant, &15);
    assert_eq!(
        err(f
            .client
            .try_execute_passkey_transfer(
                &f.token,
                &f.merchant,
                &15,
                &assertion(&f.env, &sk, &d.to_array(), 0x05)
            )
            .unwrap_err()),
        VaultError::NoPasskey
    );

    f.client
        .set_passkey(&passkey_pub(&f.env, &sk), &none(&f.env));
    assert!(f.client.get_status().has_passkey);

    // A valid assertion over the transfer digest moves the funds.
    f.client.execute_passkey_transfer(
        &f.token,
        &f.merchant,
        &15,
        &assertion(&f.env, &sk, &d.to_array(), 0x05),
    );
    assert_eq!(balance(&f, &f.merchant), 15);
    assert_eq!(f.client.nonce(), 1);

    // The nonce moved, so the old assertion's challenge no longer matches.
    assert_eq!(
        err(f
            .client
            .try_execute_passkey_transfer(
                &f.token,
                &f.merchant,
                &15,
                &assertion(&f.env, &sk, &d.to_array(), 0x05)
            )
            .unwrap_err()),
        VaultError::InvalidWebAuthn
    );

    // An assertion for a different amount is refused.
    let d15 = f.client.passkey_transfer_digest(&f.token, &f.merchant, &15);
    assert_eq!(
        err(f
            .client
            .try_execute_passkey_transfer(
                &f.token,
                &f.merchant,
                &500,
                &assertion(&f.env, &sk, &d15.to_array(), 0x05)
            )
            .unwrap_err()),
        VaultError::InvalidWebAuthn
    );
    // "User present" flag missing.
    assert_eq!(
        err(f
            .client
            .try_execute_passkey_transfer(
                &f.token,
                &f.merchant,
                &15,
                &assertion(&f.env, &sk, &d15.to_array(), 0x00)
            )
            .unwrap_err()),
        VaultError::InvalidWebAuthn
    );
    // Right challenge, wrong passkey: the signature check traps.
    let other = p256::ecdsa::SigningKey::from_slice(&[8u8; 32]).unwrap();
    assert!(f
        .client
        .try_execute_passkey_transfer(
            &f.token,
            &f.merchant,
            &15,
            &assertion(&f.env, &other, &d15.to_array(), 0x05)
        )
        .is_err());
    assert_eq!(balance(&f, &f.merchant), 15);

    // Quantum Lock revokes the passkey along with Ed25519.
    f.client.quantum_lock();
    assert!(!f.client.get_status().has_passkey);
    let d = f.client.passkey_transfer_digest(&f.token, &f.merchant, &15);
    assert_eq!(
        err(f
            .client
            .try_execute_passkey_transfer(
                &f.token,
                &f.merchant,
                &15,
                &assertion(&f.env, &sk, &d.to_array(), 0x05)
            )
            .unwrap_err()),
        VaultError::QuantumLocked
    );
    assert_eq!(
        err(f
            .client
            .try_set_passkey(&passkey_pub(&f.env, &sk), &none(&f.env))
            .unwrap_err()),
        VaultError::QuantumLocked
    );
}

// ---------------------------------------------------------------------
// Smart-account __check_auth
// ---------------------------------------------------------------------

#[test]
fn check_auth_accepts_each_signer_kind_and_honours_lock_and_freeze() {
    let f = setup();
    let env = &f.env;
    let payload = BytesN::from_array(env, &[7u8; 32]);
    let ctx: Vec<soroban_sdk::auth::Context> = Vec::new(env);
    let check = |sig: VaultSignature| {
        env.try_invoke_contract_check_auth::<VaultError>(
            &f.vault,
            &payload,
            sig.into_val(env),
            &ctx,
        )
    };
    let ed = |sk: &ed25519_dalek::SigningKey| {
        VaultSignature::Ed25519(BytesN::from_array(
            env,
            &sk.sign(&payload.to_array()).to_bytes(),
        ))
    };
    let ml = |k: &MlKey| VaultSignature::MlDsa(sigs(env, &payload, &[(0, k)]));

    assert!(check(ml(&f.k0)).is_ok());
    assert!(check(ml(&key(4))).is_err());
    assert!(check(ed(&f.ed_sk)).is_ok());

    let sk = passkey();
    f.client.set_passkey(&passkey_pub(env, &sk), &none(env));
    assert!(check(VaultSignature::Passkey(assertion(env, &sk, &payload.to_array(), 0x01))).is_ok());
    assert_eq!(
        check(VaultSignature::Passkey(assertion(env, &sk, &[1u8; 32], 0x01)))
            .unwrap_err()
            .unwrap(),
        VaultError::InvalidWebAuthn
    );

    // Guardian freeze blocks the vault as an account too.
    let g = key(51);
    let mut gpks = Vec::new(env);
    gpks.push_back(pk(env, &g));
    f.client.set_guardians(&gpks, &1, &none(env));
    f.client.quantum_lock();

    assert_eq!(
        check(ed(&f.ed_sk)).unwrap_err().unwrap(),
        VaultError::QuantumLocked
    );
    assert!(check(ml(&f.k0)).is_ok());

    let d = f.client.freeze_digest();
    f.client.freeze(&sigs(env, &d, &[(0, &g)]));
    assert_eq!(check(ml(&f.k0)).unwrap_err().unwrap(), VaultError::Frozen);
}
