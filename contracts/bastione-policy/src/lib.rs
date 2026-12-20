#![no_std]

//! # Bastione Spending Policy
//!
//! Stateful treasury spending policy for delegated operators and AI agents.
//!
//! Each policy is keyed by `(vault, agent)` and is owned by the vault:
//! every mutating entrypoint calls `vault.require_auth()`. When the vault calls
//! `enforce_spend` itself, the Soroban invoker rule satisfies that
//! authorization automatically, so no extra signature is needed.
//!
//! Policy fields:
//! - `daily_limit` — maximum spend per rolling 24h window (`86_400` seconds)
//! - `per_tx_limit` — maximum single transfer
//! - `allowlist` — approved recipient addresses (empty list = unrestricted)
//! - `valid_until` — session expiry as a ledger timestamp (`0` = no expiry).
//!   A time-boxed agent key stops working on its own, with no revoke needed.
//! - `categories` — per-category budgets inside the rolling window (empty list
//!   = any category). A spend must name a listed category and fit its budget.
//! - `active` — instant kill switch for compromised agents

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, Address, Env, String, Vec,
};

/// Rolling window length in seconds (24 hours).
pub const WINDOW_SECONDS: u64 = 86_400;
/// Maximum number of entries in a recipient allowlist.
pub const MAX_ALLOWLIST: u32 = 64;
/// Maximum number of category budgets in one policy.
pub const MAX_CATEGORIES: u32 = 16;
/// Persistent storage TTL threshold (ledgers).
pub const TTL_THRESHOLD: u32 = 1_000;
/// Persistent storage TTL extension (ledgers, ~31 days at 5s ledgers).
pub const TTL_EXTEND_TO: u32 = 535_680;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum PolicyError {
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

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum DataKey {
    Policy(Address, Address),
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PolicySet {
    #[topic]
    pub vault: Address,
    #[topic]
    pub agent: Address,
    pub daily_limit: i128,
    pub per_tx_limit: i128,
    pub allowlist_len: u32,
    pub valid_until: u64,
    pub category_count: u32,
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
pub struct SpendEnforced {
    #[topic]
    pub vault: Address,
    #[topic]
    pub agent: Address,
    pub recipient: Address,
    pub amount: i128,
    pub category: String,
    pub spent_in_window: i128,
    pub daily_limit: i128,
    pub remaining: i128,
}

#[contract]
pub struct BastionePolicyContract;

#[contractimpl]
impl BastionePolicyContract {
    pub fn version(_env: Env) -> u32 {
        2
    }

    /// Create or replace the spending policy for `agent` on behalf of `vault`.
    ///
    /// Resets the rolling window and re-activates a previously revoked agent.
    /// `valid_until = 0` means the session never expires; otherwise it must be
    /// in the future. The `spent` field of each category budget is ignored and
    /// starts at zero.
    pub fn set_policy(
        env: Env,
        vault: Address,
        agent: Address,
        daily_limit: i128,
        per_tx_limit: i128,
        allowlist: Vec<Address>,
        valid_until: u64,
        categories: Vec<CategoryBudget>,
    ) -> PolicyState {
        vault.require_auth();

        if daily_limit <= 0 || per_tx_limit <= 0 || per_tx_limit > daily_limit {
            soroban_sdk::panic_with_error!(&env, PolicyError::InvalidLimit);
        }
        if allowlist.len() > MAX_ALLOWLIST {
            soroban_sdk::panic_with_error!(&env, PolicyError::AllowlistTooLarge);
        }
        if categories.len() > MAX_CATEGORIES {
            soroban_sdk::panic_with_error!(&env, PolicyError::TooManyCategories);
        }

        let now = env.ledger().timestamp();
        if valid_until != 0 && valid_until <= now {
            soroban_sdk::panic_with_error!(&env, PolicyError::InvalidExpiry);
        }

        let mut clean = Vec::new(&env);
        for c in categories.iter() {
            if c.limit <= 0 {
                soroban_sdk::panic_with_error!(&env, PolicyError::InvalidLimit);
            }
            clean.push_back(CategoryBudget {
                name: c.name,
                limit: c.limit,
                spent: 0,
            });
        }

        let state = PolicyState {
            daily_limit,
            per_tx_limit,
            window_start: now,
            spent_in_window: 0,
            allowlist: allowlist.clone(),
            active: true,
            valid_until,
            categories: clean,
        };

        let key = DataKey::Policy(vault.clone(), agent.clone());
        env.storage().persistent().set(&key, &state);
        env.storage()
            .persistent()
            .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);

        PolicySet {
            vault,
            agent,
            daily_limit,
            per_tx_limit,
            allowlist_len: allowlist.len(),
            valid_until,
            category_count: state.categories.len(),
        }
        .publish(&env);

        state
    }

    /// Revoke a delegated agent immediately (kill switch).
    pub fn revoke_agent(env: Env, vault: Address, agent: Address) {
        vault.require_auth();

        let key = DataKey::Policy(vault.clone(), agent.clone());
        let mut state: PolicyState = env
            .storage()
            .persistent()
            .get(&key)
            .unwrap_or_else(|| soroban_sdk::panic_with_error!(&env, PolicyError::PolicyNotFound));
        state.active = false;
        env.storage().persistent().set(&key, &state);
        env.storage()
            .persistent()
            .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);

        AgentRevoked { vault, agent }.publish(&env);
    }

    /// Enforce a delegated spend. Reverts with a specific `PolicyError` when
    /// the spend violates the policy; otherwise records the spend against the
    /// rolling 24h window (and the category budget, if any) and returns the
    /// remaining daily allowance.
    pub fn enforce_spend(
        env: Env,
        vault: Address,
        agent: Address,
        recipient: Address,
        amount: i128,
        category: String,
    ) -> i128 {
        vault.require_auth();

        if amount <= 0 {
            soroban_sdk::panic_with_error!(&env, PolicyError::InvalidAmount);
        }

        let key = DataKey::Policy(vault.clone(), agent.clone());
        let mut state: PolicyState = env
            .storage()
            .persistent()
            .get(&key)
            .unwrap_or_else(|| soroban_sdk::panic_with_error!(&env, PolicyError::PolicyNotFound));

        let now = env.ledger().timestamp();
        if let Err(e) = check(&env, &mut state, &recipient, amount, &category, now) {
            soroban_sdk::panic_with_error!(&env, e);
        }

        env.storage().persistent().set(&key, &state);
        env.storage()
            .persistent()
            .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);

        let remaining = state.daily_limit - state.spent_in_window;
        SpendEnforced {
            vault,
            agent,
            recipient,
            amount,
            category,
            spent_in_window: state.spent_in_window,
            daily_limit: state.daily_limit,
            remaining,
        }
        .publish(&env);

        remaining
    }

    /// Read a policy. Reverts with `PolicyNotFound` if none exists.
    pub fn get_policy(env: Env, vault: Address, agent: Address) -> PolicyState {
        let key = DataKey::Policy(vault, agent);
        env.storage()
            .persistent()
            .get(&key)
            .unwrap_or_else(|| soroban_sdk::panic_with_error!(&env, PolicyError::PolicyNotFound))
    }

    /// Returns `true` when a policy exists for `(vault, agent)`.
    pub fn has_policy(env: Env, vault: Address, agent: Address) -> bool {
        env.storage()
            .persistent()
            .has(&DataKey::Policy(vault, agent))
    }

    /// Remaining daily allowance, accounting for an expired window. Zero when
    /// the agent is revoked or its session has expired.
    pub fn remaining(env: Env, vault: Address, agent: Address) -> i128 {
        let state = Self::get_policy(env.clone(), vault, agent);
        let now = env.ledger().timestamp();
        if !state.active || (state.valid_until != 0 && now >= state.valid_until) {
            return 0;
        }
        if now >= state.window_start.saturating_add(WINDOW_SECONDS) {
            state.daily_limit
        } else {
            state.daily_limit - state.spent_in_window
        }
    }

    /// Simulates whether `amount` to `recipient` in `category` would currently
    /// pass the policy, without mutating state.
    pub fn is_allowed(
        env: Env,
        vault: Address,
        agent: Address,
        recipient: Address,
        amount: i128,
        category: String,
    ) -> bool {
        let key = DataKey::Policy(vault, agent);
        let mut state: PolicyState = match env.storage().persistent().get(&key) {
            Some(s) => s,
            None => return false,
        };
        if amount <= 0 {
            return false;
        }
        let now = env.ledger().timestamp();
        check(&env, &mut state, &recipient, amount, &category, now).is_ok()
    }
}

/// Applies every policy rule to `state` in place. On `Ok` the spend has been
/// recorded in `state`; on `Err` `state` must be discarded.
fn check(
    env: &Env,
    state: &mut PolicyState,
    recipient: &Address,
    amount: i128,
    category: &String,
    now: u64,
) -> Result<(), PolicyError> {
    if !state.active {
        return Err(PolicyError::AgentRevoked);
    }
    if state.valid_until != 0 && now >= state.valid_until {
        return Err(PolicyError::SessionExpired);
    }
    if amount > state.per_tx_limit {
        return Err(PolicyError::ExceedsPerTxLimit);
    }
    if !state.allowlist.is_empty() && !contains(&state.allowlist, recipient) {
        return Err(PolicyError::RecipientNotAllowed);
    }

    if now >= state.window_start.saturating_add(WINDOW_SECONDS) {
        state.window_start = now;
        state.spent_in_window = 0;
        let mut reset = Vec::new(env);
        for c in state.categories.iter() {
            reset.push_back(CategoryBudget {
                name: c.name,
                limit: c.limit,
                spent: 0,
            });
        }
        state.categories = reset;
    }

    if !state.categories.is_empty() {
        let mut found: Option<u32> = None;
        for (i, c) in state.categories.iter().enumerate() {
            if &c.name == category {
                found = Some(i as u32);
                break;
            }
        }
        let idx = found.ok_or(PolicyError::CategoryNotAllowed)?;
        let mut c = state.categories.get_unchecked(idx);
        let new_cat = c
            .spent
            .checked_add(amount)
            .ok_or(PolicyError::ExceedsCategoryBudget)?;
        if new_cat > c.limit {
            return Err(PolicyError::ExceedsCategoryBudget);
        }
        c.spent = new_cat;
        state.categories.set(idx, c);
    }

    let new_spent = state
        .spent_in_window
        .checked_add(amount)
        .ok_or(PolicyError::ExceedsDailyLimit)?;
    if new_spent > state.daily_limit {
        return Err(PolicyError::ExceedsDailyLimit);
    }
    state.spent_in_window = new_spent;
    Ok(())
}

fn contains(list: &Vec<Address>, needle: &Address) -> bool {
    for item in list.iter() {
        if &item == needle {
            return true;
        }
    }
    false
}

#[cfg(test)]
mod test;
