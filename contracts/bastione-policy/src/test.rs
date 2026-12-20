#![cfg(test)]

use crate::{
    BastionePolicyContract, BastionePolicyContractClient, CategoryBudget, PolicyError,
    WINDOW_SECONDS,
};
use soroban_sdk::testutils::{Address as _, Ledger};
use soroban_sdk::{Address, Env, String, Vec};

fn err(e: Result<soroban_sdk::Error, soroban_sdk::InvokeError>) -> PolicyError {
    PolicyError::try_from(e.unwrap()).unwrap()
}

fn setup(env: &Env) -> (Address, Address, BastionePolicyContractClient<'_>) {
    env.mock_all_auths();
    let vault = Address::generate(env);
    let agent = Address::generate(env);
    let id = env.register(BastionePolicyContract, ());
    (vault, agent, BastionePolicyContractClient::new(env, &id))
}

fn list(env: &Env, addrs: &[Address]) -> Vec<Address> {
    let mut v = Vec::new(env);
    for a in addrs {
        v.push_back(a.clone());
    }
    v
}

fn cat(env: &Env, name: &str, limit: i128) -> CategoryBudget {
    CategoryBudget {
        name: String::from_str(env, name),
        limit,
        spent: 0,
    }
}

fn s(env: &Env, v: &str) -> String {
    String::from_str(env, v)
}

#[test]
fn set_and_get_policy() {
    let env = Env::default();
    let (vault, agent, client) = setup(&env);
    let merchant = Address::generate(&env);
    env.ledger().with_mut(|l| l.timestamp = 1_000);

    let state = client.set_policy(
        &vault,
        &agent,
        &100,
        &30,
        &list(&env, &[merchant]),
        &0,
        &Vec::new(&env),
    );
    assert_eq!(state.daily_limit, 100);
    assert_eq!(state.per_tx_limit, 30);
    assert_eq!(state.spent_in_window, 0);
    assert_eq!(state.window_start, 1_000);
    assert_eq!(state.valid_until, 0);
    assert!(state.active);
    assert_eq!(client.get_policy(&vault, &agent), state);
    assert!(client.has_policy(&vault, &agent));
    assert_eq!(client.remaining(&vault, &agent), 100);
    assert_eq!(client.version(), 2);
}

#[test]
fn rejects_invalid_configuration() {
    let env = Env::default();
    let (vault, agent, client) = setup(&env);
    let none = Vec::new(&env);
    let no_cats = Vec::new(&env);
    env.ledger().with_mut(|l| l.timestamp = 5_000);

    assert_eq!(
        err(client
            .try_set_policy(&vault, &agent, &100, &200, &none, &0, &no_cats)
            .unwrap_err()),
        PolicyError::InvalidLimit
    );
    assert_eq!(
        err(client
            .try_set_policy(&vault, &agent, &0, &0, &none, &0, &no_cats)
            .unwrap_err()),
        PolicyError::InvalidLimit
    );

    let mut big = Vec::new(&env);
    for _ in 0..65 {
        big.push_back(Address::generate(&env));
    }
    assert_eq!(
        err(client
            .try_set_policy(&vault, &agent, &100, &10, &big, &0, &no_cats)
            .unwrap_err()),
        PolicyError::AllowlistTooLarge
    );

    // Expiry in the past (or now) is rejected.
    assert_eq!(
        err(client
            .try_set_policy(&vault, &agent, &100, &10, &none, &5_000, &no_cats)
            .unwrap_err()),
        PolicyError::InvalidExpiry
    );

    // 17 categories exceeds MAX_CATEGORIES (16).
    let mut cats = Vec::new(&env);
    for _ in 0..17 {
        cats.push_back(cat(&env, "x", 1));
    }
    assert_eq!(
        err(client
            .try_set_policy(&vault, &agent, &100, &10, &none, &0, &cats)
            .unwrap_err()),
        PolicyError::TooManyCategories
    );

    // A category budget must be positive.
    let mut bad = Vec::new(&env);
    bad.push_back(cat(&env, "api", 0));
    assert_eq!(
        err(client
            .try_set_policy(&vault, &agent, &100, &10, &none, &0, &bad)
            .unwrap_err()),
        PolicyError::InvalidLimit
    );
}

#[test]
fn enforce_spend_tracks_rolling_window() {
    let env = Env::default();
    let (vault, agent, client) = setup(&env);
    let merchant = Address::generate(&env);
    let g = s(&env, "general");
    env.ledger().with_mut(|l| l.timestamp = 10_000);
    client.set_policy(
        &vault,
        &agent,
        &100,
        &30,
        &list(&env, &[merchant.clone()]),
        &0,
        &Vec::new(&env),
    );

    assert_eq!(client.enforce_spend(&vault, &agent, &merchant, &25, &g), 75);
    assert_eq!(client.enforce_spend(&vault, &agent, &merchant, &25, &g), 50);
    assert_eq!(client.enforce_spend(&vault, &agent, &merchant, &25, &g), 25);

    // 30 is within the per-tx cap but exceeds the remaining 25.
    assert_eq!(
        err(client
            .try_enforce_spend(&vault, &agent, &merchant, &30, &g)
            .unwrap_err()),
        PolicyError::ExceedsDailyLimit
    );

    // Window expires after 24h -> spent resets.
    env.ledger()
        .with_mut(|l| l.timestamp = 10_000 + WINDOW_SECONDS);
    assert_eq!(client.remaining(&vault, &agent), 100);
    assert_eq!(client.enforce_spend(&vault, &agent, &merchant, &30, &g), 70);
    let state = client.get_policy(&vault, &agent);
    assert_eq!(state.spent_in_window, 30);
    assert_eq!(state.window_start, 10_000 + WINDOW_SECONDS);
}

#[test]
fn enforce_spend_rejects_policy_violations() {
    let env = Env::default();
    let (vault, agent, client) = setup(&env);
    let merchant = Address::generate(&env);
    let stranger = Address::generate(&env);
    let g = s(&env, "general");
    client.set_policy(
        &vault,
        &agent,
        &100,
        &30,
        &list(&env, &[merchant.clone()]),
        &0,
        &Vec::new(&env),
    );

    assert_eq!(
        err(client
            .try_enforce_spend(&vault, &agent, &merchant, &31, &g)
            .unwrap_err()),
        PolicyError::ExceedsPerTxLimit
    );
    assert_eq!(
        err(client
            .try_enforce_spend(&vault, &agent, &stranger, &10, &g)
            .unwrap_err()),
        PolicyError::RecipientNotAllowed
    );
    assert_eq!(
        err(client
            .try_enforce_spend(&vault, &agent, &merchant, &0, &g)
            .unwrap_err()),
        PolicyError::InvalidAmount
    );

    assert!(client.is_allowed(&vault, &agent, &merchant, &30, &g));
    assert!(!client.is_allowed(&vault, &agent, &merchant, &31, &g));
    assert!(!client.is_allowed(&vault, &agent, &stranger, &10, &g));
    // is_allowed never records a spend.
    assert_eq!(client.get_policy(&vault, &agent).spent_in_window, 0);
}

#[test]
fn session_key_expires_on_its_own() {
    let env = Env::default();
    let (vault, agent, client) = setup(&env);
    let merchant = Address::generate(&env);
    let g = s(&env, "general");
    env.ledger().with_mut(|l| l.timestamp = 1_000);

    // Valid for one hour.
    client.set_policy(
        &vault,
        &agent,
        &100,
        &30,
        &Vec::new(&env),
        &4_600,
        &Vec::new(&env),
    );
    assert_eq!(client.enforce_spend(&vault, &agent, &merchant, &10, &g), 90);

    // One second before expiry still works.
    env.ledger().with_mut(|l| l.timestamp = 4_599);
    assert_eq!(client.enforce_spend(&vault, &agent, &merchant, &10, &g), 80);

    // At the expiry timestamp the key is dead, with no revoke transaction.
    env.ledger().with_mut(|l| l.timestamp = 4_600);
    assert_eq!(
        err(client
            .try_enforce_spend(&vault, &agent, &merchant, &10, &g)
            .unwrap_err()),
        PolicyError::SessionExpired
    );
    assert_eq!(client.remaining(&vault, &agent), 0);
    assert!(!client.is_allowed(&vault, &agent, &merchant, &10, &g));
    // The policy is still marked active: expiry is separate from revocation.
    assert!(client.get_policy(&vault, &agent).active);
}

#[test]
fn category_budgets_are_enforced_and_reset_with_the_window() {
    let env = Env::default();
    let (vault, agent, client) = setup(&env);
    let merchant = Address::generate(&env);
    env.ledger().with_mut(|l| l.timestamp = 1_000);

    let mut cats = Vec::new(&env);
    cats.push_back(cat(&env, "invoices", 60));
    cats.push_back(cat(&env, "api", 20));
    client.set_policy(&vault, &agent, &100, &50, &Vec::new(&env), &0, &cats);

    let invoices = s(&env, "invoices");
    let api = s(&env, "api");

    assert_eq!(
        client.enforce_spend(&vault, &agent, &merchant, &40, &invoices),
        60
    );
    assert_eq!(client.enforce_spend(&vault, &agent, &merchant, &15, &api), 45);

    // 10 more would take "api" to 25 of 20.
    assert_eq!(
        err(client
            .try_enforce_spend(&vault, &agent, &merchant, &10, &api)
            .unwrap_err()),
        PolicyError::ExceedsCategoryBudget
    );
    // 30 more would take "invoices" to 70 of 60, though the daily cap has room.
    assert_eq!(
        err(client
            .try_enforce_spend(&vault, &agent, &merchant, &30, &invoices)
            .unwrap_err()),
        PolicyError::ExceedsCategoryBudget
    );
    // A category that is not listed is refused outright.
    assert_eq!(
        err(client
            .try_enforce_spend(&vault, &agent, &merchant, &1, &s(&env, "payroll"))
            .unwrap_err()),
        PolicyError::CategoryNotAllowed
    );

    let state = client.get_policy(&vault, &agent);
    assert_eq!(state.categories.get(0).unwrap().spent, 40);
    assert_eq!(state.categories.get(1).unwrap().spent, 15);
    assert_eq!(state.spent_in_window, 55);

    // A new window clears category spend too.
    env.ledger()
        .with_mut(|l| l.timestamp = 1_000 + WINDOW_SECONDS);
    assert_eq!(client.enforce_spend(&vault, &agent, &merchant, &20, &api), 80);
    let state = client.get_policy(&vault, &agent);
    assert_eq!(state.categories.get(0).unwrap().spent, 0);
    assert_eq!(state.categories.get(1).unwrap().spent, 20);
}

#[test]
fn empty_allowlist_and_categories_are_unrestricted() {
    let env = Env::default();
    let (vault, agent, client) = setup(&env);
    let anyone = Address::generate(&env);
    client.set_policy(
        &vault,
        &agent,
        &50,
        &20,
        &Vec::new(&env),
        &0,
        &Vec::new(&env),
    );
    assert_eq!(
        client.enforce_spend(&vault, &agent, &anyone, &20, &s(&env, "anything")),
        30
    );
}

#[test]
fn revoke_agent_blocks_spending_until_reactivated() {
    let env = Env::default();
    let (vault, agent, client) = setup(&env);
    let merchant = Address::generate(&env);
    let allow = list(&env, &[merchant.clone()]);
    let g = s(&env, "general");
    let no_cats = Vec::new(&env);
    client.set_policy(&vault, &agent, &100, &30, &allow, &0, &no_cats);

    client.revoke_agent(&vault, &agent);
    assert!(!client.get_policy(&vault, &agent).active);
    assert_eq!(client.remaining(&vault, &agent), 0);
    assert_eq!(
        err(client
            .try_enforce_spend(&vault, &agent, &merchant, &10, &g)
            .unwrap_err()),
        PolicyError::AgentRevoked
    );

    let state = client.set_policy(&vault, &agent, &100, &30, &allow, &0, &no_cats);
    assert!(state.active);
    assert_eq!(client.enforce_spend(&vault, &agent, &merchant, &10, &g), 90);
}

#[test]
fn missing_policy_errors() {
    let env = Env::default();
    let (vault, agent, client) = setup(&env);
    let merchant = Address::generate(&env);
    assert_eq!(
        err(client.try_get_policy(&vault, &agent).unwrap_err()),
        PolicyError::PolicyNotFound
    );
    assert_eq!(
        err(client
            .try_enforce_spend(&vault, &agent, &merchant, &1, &s(&env, "general"))
            .unwrap_err()),
        PolicyError::PolicyNotFound
    );
    assert_eq!(
        err(client.try_revoke_agent(&vault, &agent).unwrap_err()),
        PolicyError::PolicyNotFound
    );
}

#[test]
fn requires_vault_authorization() {
    let env = Env::default();
    let vault = Address::generate(&env);
    let agent = Address::generate(&env);
    let id = env.register(BastionePolicyContract, ());
    let client = BastionePolicyContractClient::new(&env, &id);

    // No auth entries and no mock_all_auths -> require_auth(vault) fails.
    assert!(client
        .try_set_policy(
            &vault,
            &agent,
            &100,
            &10,
            &Vec::new(&env),
            &0,
            &Vec::new(&env)
        )
        .is_err());
}
