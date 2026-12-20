# Bastione — Technical Specification & Architecture

> **Post-Quantum Institutional Smart Treasury with Delegated Agent Operations & Atomic Fleet Upgrades on Stellar**
> Target Hackathon: **Stellar Hacks: Full Orbit** (Deadline: Dec 29, 2026)

> **Status note.** This is the original design specification. The implementation has since grown beyond it: an M-of-N ML-DSA-65 root, guardians with freeze and recovery, a passkey signer, time-boxed agent sessions with category budgets, on-chain payment receipts, governed canary upgrades and a fifth contract, `bastione-registry`. Root entrypoints now take `sigs: Vec<MlDsaSig>` instead of a single optional signature. [README.md](./README.md) describes the contracts as built.

---

## 1. Executive Summary

**Bastione** is a non-custodial institutional smart treasury built on Stellar Protocol 30 ("Bell"). It solves two urgent problems for Stellar's $5B+ RWA and stablecoin ecosystem:

1. **Zero-Disruption Quantum Migration:** Organizations can inspect any existing Stellar `G...` address for quantum exposure, deploy a hybrid smart treasury (`Ed25519 + WebAuthn Passkey + ML-DSA-65`), and flip a one-click **Quantum Lock** that revokes all classical Ed25519 signers and enforces pure FIPS 204 ML-DSA-65 post-quantum verification on-chain.
2. **Policy-Bound Delegated Agent Operations:** Day-to-day treasury ops (AI agents settling approved vendor invoices or x402/MPP bills) operate via scoped delegated signers bound to an on-chain **Spending Policy** (daily rolling cap + per-tx cap + recipient allowlist) — never touching the ML-DSA root key.
3. **Atomic Fleet Upgrades:** Every org vault is deployed via a **Protocol 28 Shared-Executable Factory** (`Env::executable_refs()` + `ContractExecutable::ExternalRef`). A single governance upgrade (`v1 → v2`) patches every deployed vault simultaneously.

---

## 2. Verified 2026 Stellar Stack & Toolchain

| Component | Version / Standard | Purpose |
| :--- | :--- | :--- |
| **Stellar CLI** | `30.1.0` | Build, test, deploy, invoke, and Stellar Registry publishing |
| **Soroban Rust SDK** | `30.1.0` (`wasm32v1-none`) | Protocol 30 ML-DSA host functions (`ml_dsa_65_verify`) + Protocol 28 `executable_refs()` |
| **OpenZeppelin Compatibility** | `Verifier` ABI (`stellar-accounts 0.8.0` compatible) | `mldsa-verifier` exposes the standard `verify(payload, key_data, sig_data) -> bool` ABI so any OZ v0.8 Smart Account can also plug it in |
| **JavaScript SDK** | `@stellar/stellar-sdk` `17.5.0` | Testnet RPC, simulation, Soroban auth entry signing, tx submission |
| **Browser ML-DSA** | `@noble/post-quantum` `0.8.0` | Pure-TS audited FIPS 204 `ml_dsa65` keygen & signing (zero WASM bundler issues) |
| **Smart Account Helpers** | `smart-account-kit` `0.11.1` | Passkey (`secp256r1`) & smart-account client utilities |

> **Architectural Note on Cargo Versions:** `stellar-accounts = "=0.8.0"` currently depends on `soroban-sdk ^28.0.0`, while Protocol 30's native `ml_dsa_*_verify` host functions live in `soroban-sdk 30.x`. Compiling Bastione's 4 contracts on `soroban-sdk 30.1.0` while keeping `mldsa-verifier` ABI-compatible with OpenZeppelin's `Verifier` interface gives us **both** native Protocol 30 ML-DSA host functions **and** drop-in interoperability with OpenZeppelin v0.8 Smart Accounts.

---

## 3. Contract Architecture

```mermaid
flowchart TB
    Factory["bastione-factory\n(Protocol 28 Shared Executables)\nupgrade_fleet(new_wasm_hash)"]
    V1["Org Vault A (C...)\nExternalRef -> Vault WASM"]
    V2["Org Vault B (C...)\nExternalRef -> Vault WASM"]
    Verifier["bastione-mldsa-verifier\n(Protocol 30 CAP-0087)\nenv.crypto().ml_dsa_65_verify()"]
    Policy["bastione-policy\nDaily Rolling Cap + Per-Tx Cap\n+ Recipient Allowlist"]
    Token["Stellar Asset Contract (SAC)\nUSDC / XLM / RWA Token"]

    Factory -- "deploy_vault() via ExternalRef" --> V1
    Factory -- "deploy_vault() via ExternalRef" --> V2
    V1 -- "verify ML-DSA-65 sig" --> Verifier
    V1 -- "enforce(vault, agent, token, to, amt)" --> Policy
    V1 -- "transfer(vault, to, amt)" --> Token
```

### 3.1 `contracts/mldsa-verifier`
Standalone, reusable **FIPS 204 ML-DSA External Verifier** on Soroban (Protocol 30 CAP-0087).
- `verify(env, signature_payload: Bytes, key_data: Bytes, sig_data: Bytes) -> bool`
  - Default algorithm: **ML-DSA-65** (NIST Level 3; public key = 1,952 bytes, signature = 3,309 bytes).
  - Calls `env.crypto().ml_dsa_65_verify(&pk, &signature_payload, &sig)` (native Stellar Core host function).
- `verify_with_level(env, level: u32, payload: Bytes, key_data: Bytes, sig_data: Bytes, context: Bytes) -> bool`
  - Supports `44` (`ml_dsa_44_verify`), `65` (`ml_dsa_65_verify`), and `87` (`ml_dsa_87_verify`).

### 3.2 `contracts/bastione-policy`
Stateful **Treasury Spending Policy** contract for delegated operators & AI agents.
- **Storage per `(vault, agent)`:**
  - `daily_limit: i128` — max spend per rolling 24h (`86_400`s) window
  - `per_tx_limit: i128` — max single transfer
  - `window_start: u64` & `spent_in_window: i128`
  - `allowlist: Vec<Address>` — approved recipient/merchant addresses
  - `active: bool` — instant kill-switch for compromised agents
- **Entrypoints:**
  - `set_policy(vault, agent, daily_limit, per_tx_limit, allowlist)` (requires `vault.require_auth()`)
  - `revoke_agent(vault, agent)` (requires `vault.require_auth()`)
  - `enforce_spend(vault, agent, recipient, amount)` (requires `vault.require_auth()`; reverts with `ExceedsPerTxLimit`, `ExceedsDailyLimit`, `RecipientNotAllowed`, or `AgentRevoked`)
  - `get_policy(vault, agent) -> PolicyState`

### 3.3 `contracts/bastione-vault`
**Hybrid Post-Quantum Institutional Smart Account** (`CustomAccountInterface` + treasury execution methods).
- **Control Modes:**
  - `Hybrid` (default on deploy): Accepts **Ed25519 root key** OR **ML-DSA-65 root key** for admin/treasury actions.
  - `QuantumLocked`: Activated via `quantum_lock()`. Permanently revokes Ed25519 root authorization and requires **ML-DSA-65** for all root & admin actions.
- **Core Entrypoints:**
  - `__constructor(factory, verifier, policy, ed25519_root, mldsa_root_pk)`
  - `version() -> u32` — returns `1` in `v1` WASM and `2` in `v2` WASM (used to prove live Protocol 28 atomic fleet upgrade!).
  - `quantum_lock()` — requires root auth; transitions mode to `QuantumLocked` and emits `QuantumLocked` event.
  - `add_agent(agent, daily_limit, per_tx_limit, allowlist)` — root-authorized; registers delegated agent & configures `bastione-policy`.
  - `revoke_agent(agent)` — root-authorized; revokes agent in `bastione-policy`.
  - `execute_root_transfer(token, to, amount, mldsa_sig_optional)` — executes treasury transfer under root control (rejects Ed25519 once Quantum Locked; verifies ML-DSA-65 via `mldsa-verifier`).
  - `execute_agent_transfer(agent, token, to, amount)` — requires `agent.require_auth()`; enforces `bastione-policy::enforce_spend(...)`, then executes `token.transfer(vault, to, amount)`.
  - `get_status() -> VaultStatus` — returns `{ version, quantum_locked, ed25519_root, mldsa_pk_hash, verifier, policy }`.

### 3.4 `contracts/bastione-factory`
**Protocol 28 Shared-Executable Fleet Factory** (CAP-0085).
- Uses `env.executable_refs()` to store a shared executable tag pointing to the active `bastione-vault` WASM hash.
- `init(admin, initial_vault_wasm_hash, verifier, policy)`
- `deploy_vault(salt, ed25519_root, mldsa_root_pk) -> Address` — deploys a new vault via `ContractExecutable::ExternalRef` referencing the factory's shared executable.
- `upgrade_fleet(new_vault_wasm_hash)` — requires `admin.require_auth()`; updates the shared executable reference in one atomic tx so **every** deployed vault immediately runs `v2`.
- `list_vaults() -> Vec<Address>` & `current_wasm_hash() -> BytesN<32>`.

---

## 4. 2-Minute Judge Demo Flow (Every Step = Live Testnet Tx)

1. **Quantum Readiness Check (5s):** Paste any Stellar `G...` address (or connect Varial/Freighter / Friendbot test account) → flags `"Classical Ed25519 Only — Quantum Exposed"`.
2. **Generate ML-DSA-65 Keypair (5s):** In-browser FIPS 204 `ml_dsa65` keygen via `@noble/post-quantum` (displays public key fingerprint & NIST Level 3 badge).
3. **Deploy Vaults from P28 Factory (20s):** One click deploys **Vault A** (and optional **Vault B**) via `bastione-factory` shared executable (`version() == 1`).
4. **Configure Delegated Agent Policy (15s):** Add Treasury Agent signer with `100 XLM` daily cap + approved merchant address.
5. **Agent Spend Passes vs. Reverts (20s):**
   - Agent sends `25 XLM` to approved merchant → **Succeeds** (tx hash + updated daily spend `25 / 100`).
   - Agent attempts `90 XLM` (exceeds `100` cap) → **Reverts on-chain** with `ExceedsDailyLimit`.
6. **Trigger Quantum Lock + ML-DSA-Only Transfer (30s):**
   - Click **Quantum Lock** → classical Ed25519 root is revoked on-chain.
   - Attempt Ed25519 transfer → **Reverts** (`QuantumLocked`).
   - Sign transfer in-browser with **ML-DSA-65** → **Succeeds** on Protocol 30 Testnet (tx hash shown).
7. **Atomic Fleet Upgrade (25s):**
   - Click **Upgrade Fleet (`v1 → v2`)** on the factory → 1 transaction updates the shared executable; both Vault A and Vault B immediately report `version() == 2`.

---

## 5. Repository Layout

```text
/Users/mrnetwork/Bastione/
├── Cargo.toml                        # Rust workspace (soroban-sdk 30.1.0)
├── SPEC.md                           # This technical specification
├── README.md                         # Judge-ready quickstart, contract IDs & tx hashes
├── AGENTS.md                         # Clear run/test instructions for judges & agents
├── contracts/
│   ├── mldsa-verifier/               # Protocol 30 CAP-0087 ML-DSA-65/44/87 verifier
│   ├── bastione-policy/              # Delegated agent daily cap & allowlist policy
│   ├── bastione-vault/               # Hybrid Ed25519 + ML-DSA smart treasury vault
│   └── bastione-factory/             # Protocol 28 CAP-0085 shared-executable factory
├── apps/
│   └── web/                          # Vite + React + TS + Tailwind demo workbench
└── scripts/
    ├── deploy-testnet.sh             # One-command build & Testnet deployment
    └── agent-demo.ts                 # Standalone CLI Treasury Agent demo
```
