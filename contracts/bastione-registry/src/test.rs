#![cfg(test)]

use crate::{BastioneRegistryContract, BastioneRegistryContractClient, RegistryError};
use bastione_mldsa_verifier::MldsaVerifierContract;
use bastione_policy::BastionePolicyContract;
use bastione_vault::{BastioneVaultContract, BastioneVaultContractClient};
use soroban_sdk::address_payload::AddressPayload;
use soroban_sdk::testutils::{Address as _, Ledger};
use soroban_sdk::{contract, contractimpl, contracttype, Address, Bytes, BytesN, Env};

/// Stand-in for the factory: answers `is_vault` from a list the test fills.
#[contract]
struct MockFactory;

#[contracttype]
enum MockKey {
    Vault(Address),
}

#[contractimpl]
impl MockFactory {
    pub fn add(env: Env, vault: Address) {
        env.storage().persistent().set(&MockKey::Vault(vault), &true);
    }
    pub fn is_vault(env: Env, vault: Address) -> bool {
        env.storage()
            .persistent()
            .get(&MockKey::Vault(vault))
            .unwrap_or(false)
    }
}

struct Fixture {
    env: Env,
    registry: BastioneRegistryContractClient<'static>,
    factory: MockFactoryClient<'static>,
    verifier: Address,
    policy: Address,
}

fn setup() -> Fixture {
    let env = Env::default();
    env.mock_all_auths();
    let factory_id = env.register(MockFactory, ());
    let registry_id = env.register(BastioneRegistryContract, (factory_id.clone(),));
    Fixture {
        registry: BastioneRegistryContractClient::new(&env, &registry_id),
        factory: MockFactoryClient::new(&env, &factory_id),
        verifier: env.register(MldsaVerifierContract, ()),
        policy: env.register(BastionePolicyContract, ()),
        env,
    }
}

fn new_vault(f: &Fixture, seed: u8) -> (Address, BastioneVaultContractClient<'static>) {
    let root = AddressPayload::AccountIdPublicKeyEd25519(BytesN::from_array(&f.env, &[seed; 32]))
        .to_address(&f.env);
    let id = f.env.register(
        BastioneVaultContract,
        (
            f.factory.address.clone(),
            f.verifier.clone(),
            f.policy.clone(),
            root,
            Bytes::from_slice(&f.env, &[seed; 1952]),
        ),
    );
    (id.clone(), BastioneVaultContractClient::new(&f.env, &id))
}

#[test]
fn attests_a_factory_vault_and_tracks_quantum_lock() {
    let f = setup();
    let (vault, vault_client) = new_vault(&f, 3);
    f.factory.add(&vault);
    f.env.ledger().with_mut(|l| l.timestamp = 4_242);

    let a = f.registry.attest(&vault);
    assert_eq!(a.vault, vault);
    assert_eq!(a.version, 1);
    assert!(!a.quantum_locked);
    assert!(!a.frozen);
    assert_eq!((a.root_key_count, a.root_threshold, a.guardian_count), (1, 1, 0));
    assert_eq!(a.mldsa_pk_hash, vault_client.mldsa_pk_hash());
    assert_eq!(a.attested_at, 4_242);
    assert_eq!(f.registry.get_attestation(&vault), Some(a));
    assert_eq!(f.registry.count(), 1);
    assert!(f.registry.is_bastione_vault(&vault));
    assert!(!f.registry.is_quantum_safe(&vault));

    // The live check follows the vault at once; the snapshot waits for a
    // fresh attestation.
    vault_client.quantum_lock();
    assert!(f.registry.is_quantum_safe(&vault));
    assert!(!f.registry.get_attestation(&vault).unwrap().quantum_locked);

    let b = f.registry.attest(&vault);
    assert!(b.quantum_locked);
    assert_eq!(f.registry.count(), 1);
    assert_eq!(f.registry.list_attested().get(0).unwrap(), vault);
}

#[test]
fn refuses_anything_the_factory_did_not_deploy() {
    let f = setup();

    // A real vault contract that this factory never registered.
    let (stray, stray_client) = new_vault(&f, 5);
    stray_client.quantum_lock();
    let e = f.registry.try_attest(&stray).unwrap_err().unwrap();
    assert_eq!(
        RegistryError::try_from(e).unwrap(),
        RegistryError::NotABastioneVault
    );
    assert!(!f.registry.is_quantum_safe(&stray));
    assert_eq!(f.registry.get_attestation(&stray), None);

    // An ordinary address.
    let account = Address::generate(&f.env);
    assert!(!f.registry.is_quantum_safe(&account));
    assert!(!f.registry.is_bastione_vault(&account));
    assert_eq!(f.registry.count(), 0);
}

#[test]
fn a_registered_address_that_is_not_a_vault_is_unreadable() {
    let f = setup();
    // The factory vouches for an address with no vault code behind it.
    let fake = f.env.register(MockFactory, ());
    f.factory.add(&fake);
    let e = f.registry.try_attest(&fake).unwrap_err().unwrap();
    assert_eq!(
        RegistryError::try_from(e).unwrap(),
        RegistryError::VaultUnreadable
    );
    assert!(!f.registry.is_quantum_safe(&fake));
}
