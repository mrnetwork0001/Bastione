#![cfg(test)]

extern crate std;

use crate::{BastioneFactoryContract, BastioneFactoryContractClient, FactoryError};
use soroban_sdk::testutils::{Address as _, Ledger};
use soroban_sdk::{Address, Bytes, BytesN, Env, Executable, Vec};

/// Minimal valid WASM standing in for the vault in factory unit tests. It
/// exports `__constructor(5 args)` and `set_channel(1 arg)`, both returning
/// `Val::VOID`, plus the `contractenvmetav0` section the host requires.
/// `set_channel` does nothing here, so these tests cover the factory's
/// governance logic; the real executable switch of a canary vault is checked
/// against the real vault WASM by `scripts/e2e-demo.ts` on Testnet.
const MOCK_VAULT_WASM: &[u8] = &[
        0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00, 0x01, 0x0f, 0x02, 0x60,
        0x05, 0x7e, 0x7e, 0x7e, 0x7e, 0x7e, 0x01, 0x7e, 0x60, 0x01, 0x7e, 0x01,
        0x7e, 0x03, 0x03, 0x02, 0x00, 0x01, 0x07, 0x1f, 0x02, 0x0d, 0x5f, 0x5f,
        0x63, 0x6f, 0x6e, 0x73, 0x74, 0x72, 0x75, 0x63, 0x74, 0x6f, 0x72, 0x00,
        0x00, 0x0b, 0x73, 0x65, 0x74, 0x5f, 0x63, 0x68, 0x61, 0x6e, 0x6e, 0x65,
        0x6c, 0x00, 0x01, 0x0a, 0x0b, 0x02, 0x04, 0x00, 0x42, 0x02, 0x0b, 0x04,
        0x00, 0x42, 0x02, 0x0b, 0x00, 0x1e, 0x11, 0x63, 0x6f, 0x6e, 0x74, 0x72,
        0x61, 0x63, 0x74, 0x65, 0x6e, 0x76, 0x6d, 0x65, 0x74, 0x61, 0x76, 0x30,
        0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x1e, 0x00, 0x00, 0x00, 0x00,
];

fn err(e: Result<soroban_sdk::Error, soroban_sdk::InvokeError>) -> FactoryError {
    FactoryError::try_from(e.unwrap()).unwrap()
}

struct Fixture {
    env: Env,
    client: BastioneFactoryContractClient<'static>,
    admin: Address,
    v1: BytesN<32>,
    v2: BytesN<32>,
}

fn setup() -> Fixture {
    let env = Env::default();
    env.mock_all_auths();

    let v1 = env
        .deployer()
        .upload_contract_wasm(Bytes::from_slice(&env, MOCK_VAULT_WASM));
    // Same module plus a trailing custom section, so it has a different hash.
    let mut v2_bytes = MOCK_VAULT_WASM.to_vec();
    v2_bytes.extend_from_slice(&[0x00, 0x04, 0x03, b'v', b'2', b'!']);
    let v2 = env
        .deployer()
        .upload_contract_wasm(Bytes::from_slice(&env, &v2_bytes));
    assert_ne!(v1, v2);

    let admin = Address::generate(&env);
    let id = env.register(
        BastioneFactoryContract,
        (
            admin.clone(),
            v1.clone(),
            Address::generate(&env),
            Address::generate(&env),
        ),
    );
    Fixture {
        client: BastioneFactoryContractClient::new(&env, &id),
        env,
        admin,
        v1,
        v2,
    }
}

fn deploy(f: &Fixture, salt: u8) -> Address {
    f.client.deploy_vault(
        &BytesN::from_array(&f.env, &[salt; 32]),
        &Address::generate(&f.env),
        &Bytes::from_slice(&f.env, &[7u8; 1952]),
    )
}

fn runs(vault: &Address, hash: &BytesN<32>) -> bool {
    vault.executable() == Some(Executable::Wasm(hash.clone()))
}

fn admins(f: &Fixture, extra: &[&Address]) -> Vec<Address> {
    let mut v = Vec::new(&f.env);
    v.push_back(f.admin.clone());
    for a in extra {
        v.push_back((*a).clone());
    }
    v
}

#[test]
fn constructor_publishes_shared_executable_with_default_governance() {
    let f = setup();
    let config = f.client.get_config();
    assert_eq!(config.admin, f.admin);
    assert_eq!(config.current_wasm_hash, f.v1);
    assert_eq!(config.vault_count, 0);
    assert_eq!(config.tag, f.client.vault_tag());
    assert_eq!(f.client.current_wasm_hash(), f.v1);
    assert_eq!(f.client.canary_wasm_hash(), None);
    assert_eq!(f.client.version(), 2);

    let gov = f.client.get_governance();
    assert_eq!(gov.admins.len(), 1);
    assert_eq!(gov.threshold, 1);
    assert_eq!(gov.timelock_secs, 0);
    assert_eq!(f.client.get_proposal(), None);
}

#[test]
fn deploy_vault_uses_external_ref_and_is_recorded() {
    let f = setup();
    let salt = BytesN::from_array(&f.env, &[1u8; 32]);
    let predicted = f.client.predict_vault_address(&salt);
    let vault = deploy(&f, 1);
    assert_eq!(vault, predicted);
    assert!(runs(&vault, &f.v1));
    assert!(f.client.is_vault(&vault));
    assert!(!f.client.is_vault(&Address::generate(&f.env)));
    assert_eq!(f.client.list_vaults().get(0).unwrap(), vault);

    let vault2 = deploy(&f, 2);
    assert_ne!(vault, vault2);
    assert_eq!(f.client.vault_count(), 2);
}

#[test]
fn deploy_with_same_salt_twice_fails() {
    let f = setup();
    deploy(&f, 5);
    assert!(f
        .client
        .try_deploy_vault(
            &BytesN::from_array(&f.env, &[5u8; 32]),
            &Address::generate(&f.env),
            &Bytes::from_slice(&f.env, &[7u8; 1952]),
        )
        .is_err());
}

#[test]
fn upgrade_fleet_switches_every_vault_in_one_call() {
    let f = setup();
    let a = deploy(&f, 1);
    let b = deploy(&f, 2);
    assert!(runs(&a, &f.v1) && runs(&b, &f.v1));

    let old = f.client.upgrade_fleet(&f.v2);
    assert_eq!(old, f.v1);
    assert_eq!(f.client.current_wasm_hash(), f.v2);
    assert!(runs(&a, &f.v2) && runs(&b, &f.v2));
}

#[test]
fn upgrade_fleet_requires_admin_auth() {
    let f = setup();
    f.env.set_auths(&[]);
    assert!(f.client.try_upgrade_fleet(&f.v2).is_err());
    assert_eq!(f.client.current_wasm_hash(), f.v1);
}

#[test]
fn configure_governance_validates_input() {
    let f = setup();
    let b = Address::generate(&f.env);
    let outsider = Address::generate(&f.env);

    assert_eq!(
        err(f
            .client
            .try_configure_governance(&outsider, &admins(&f, &[&b]), &2, &60)
            .unwrap_err()),
        FactoryError::NotAdmin
    );
    // Threshold above the number of admins.
    assert_eq!(
        err(f
            .client
            .try_configure_governance(&f.admin, &admins(&f, &[&b]), &3, &60)
            .unwrap_err()),
        FactoryError::InvalidGovernance
    );
    // The same admin listed twice.
    assert_eq!(
        err(f
            .client
            .try_configure_governance(&f.admin, &admins(&f, &[&b, &b]), &2, &60)
            .unwrap_err()),
        FactoryError::InvalidGovernance
    );

    f.client
        .configure_governance(&f.admin, &admins(&f, &[&b]), &2, &60);
    let gov = f.client.get_governance();
    assert_eq!((gov.admins.len(), gov.threshold, gov.timelock_secs), (2, 2, 60));

    // Once more than one approval is needed, one admin cannot rewrite it.
    assert_eq!(
        err(f
            .client
            .try_configure_governance(&f.admin, &admins(&f, &[]), &1, &0)
            .unwrap_err()),
        FactoryError::GovernanceRequired
    );
}

#[test]
fn governed_upgrade_needs_approvals_canary_and_timelock() {
    let f = setup();
    let a = deploy(&f, 1);
    let b = deploy(&f, 2);
    let admin2 = Address::generate(&f.env);
    let admin3 = Address::generate(&f.env);
    let outsider = Address::generate(&f.env);
    f.env.ledger().with_mut(|l| l.timestamp = 10_000);

    // 2-of-3 admins, one hour timelock.
    f.client
        .configure_governance(&f.admin, &admins(&f, &[&admin2, &admin3]), &2, &3_600);

    // The one-transaction path is closed.
    assert_eq!(
        err(f.client.try_upgrade_fleet(&f.v2).unwrap_err()),
        FactoryError::GovernanceRequired
    );
    assert_eq!(
        err(f.client.try_propose_upgrade(&outsider, &f.v2).unwrap_err()),
        FactoryError::NotAdmin
    );
    assert_eq!(
        err(f.client.try_approve_upgrade(&admin2).unwrap_err()),
        FactoryError::NoProposal
    );

    let id = f.client.propose_upgrade(&f.admin, &f.v2);
    assert_eq!(id, 1);
    let p = f.client.get_proposal().unwrap();
    assert_eq!(p.approvals.len(), 1);
    assert_eq!(p.eta, 13_600);
    assert_eq!(p.new_wasm_hash, f.v2);
    // The proposal publishes the new hash on the canary channel only.
    assert_eq!(f.client.canary_wasm_hash(), Some(f.v2.clone()));
    assert_eq!(f.client.current_wasm_hash(), f.v1);
    assert_eq!(
        err(f.client.try_propose_upgrade(&admin2, &f.v2).unwrap_err()),
        FactoryError::ProposalPending
    );

    // One approval of two: neither canary nor execution is allowed.
    assert_eq!(
        err(f.client.try_canary_upgrade(&f.admin, &a).unwrap_err()),
        FactoryError::NotEnoughApprovals
    );
    assert_eq!(
        err(f.client.try_execute_upgrade(&f.admin).unwrap_err()),
        FactoryError::NotEnoughApprovals
    );
    assert_eq!(
        err(f.client.try_approve_upgrade(&f.admin).unwrap_err()),
        FactoryError::AlreadyApproved
    );
    assert_eq!(f.client.approve_upgrade(&admin2), 2);

    // Canary rollout is allowed during the timelock, for factory vaults only.
    assert_eq!(
        err(f
            .client
            .try_canary_upgrade(&f.admin, &Address::generate(&f.env))
            .unwrap_err()),
        FactoryError::NotAVault
    );
    f.client.canary_upgrade(&admin2, &a);
    assert_eq!(
        err(f.client.try_canary_upgrade(&admin2, &a).unwrap_err()),
        FactoryError::AlreadyCanary
    );
    assert_eq!(f.client.get_proposal().unwrap().canaries.len(), 1);

    // Fleet execution waits for the timelock.
    assert_eq!(
        err(f.client.try_execute_upgrade(&admin3).unwrap_err()),
        FactoryError::TimelockNotElapsed
    );
    f.env.ledger().with_mut(|l| l.timestamp = 13_599);
    assert_eq!(
        err(f.client.try_execute_upgrade(&admin3).unwrap_err()),
        FactoryError::TimelockNotElapsed
    );
    assert!(runs(&b, &f.v1));

    f.env.ledger().with_mut(|l| l.timestamp = 13_600);
    assert_eq!(f.client.execute_upgrade(&admin3), f.v1);
    assert_eq!(f.client.current_wasm_hash(), f.v2);
    assert!(runs(&b, &f.v2));
    assert_eq!(f.client.get_proposal(), None);

    // A new proposal gets the next id.
    assert_eq!(f.client.propose_upgrade(&admin2, &f.v1), 2);
}

#[test]
fn cancel_upgrade_drops_the_proposal_and_leaves_the_fleet_alone() {
    let f = setup();
    let a = deploy(&f, 1);
    let admin2 = Address::generate(&f.env);
    f.client
        .configure_governance(&f.admin, &admins(&f, &[&admin2]), &2, &600);

    f.client.propose_upgrade(&f.admin, &f.v2);
    f.client.approve_upgrade(&admin2);
    f.client.canary_upgrade(&f.admin, &a);

    assert_eq!(
        err(f
            .client
            .try_cancel_upgrade(&Address::generate(&f.env))
            .unwrap_err()),
        FactoryError::NotAdmin
    );
    f.client.cancel_upgrade(&admin2);
    assert_eq!(f.client.get_proposal(), None);
    assert_eq!(f.client.current_wasm_hash(), f.v1);
    assert_eq!(
        err(f.client.try_execute_upgrade(&f.admin).unwrap_err()),
        FactoryError::NoProposal
    );
}
