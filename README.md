# Bastione

**A post-quantum smart treasury for institutions on Stellar.** Built for **Stellar Hacks: Full Orbit (December 2026)**.

Bastione is a non-custodial treasury vault for organizations holding RWA and stablecoins on Stellar. Its root is a set of FIPS 204 ML-DSA-65 keys verified natively on Soroban, its day-to-day spending is delegated to agents under an on-chain policy, and every vault in a fleet is upgraded from one place.

## What it does

**Three pillars**

1. **Post-quantum root control (Protocol 30, CAP-0087).** A vault starts in Hybrid mode: its Ed25519 root or its ML-DSA-65 root can act. **Quantum Lock** permanently revokes the classical signers, after which every root action needs ML-DSA-65 signatures checked with the native `ml_dsa_65_verify` host function.
2. **Delegated agent operations.** Operators and AI agents spend with their own keys, inside a policy the vault enforces on-chain: a rolling 24h cap, a per-transaction cap and a recipient allowlist. They never touch a root key.
3. **Atomic fleet upgrades (Protocol 28, CAP-0085).** Every vault is deployed by a factory as `ContractExecutable::ExternalRef`. One transaction that updates the factory's executable reference upgrades every vault.

**Eight features built on top**

| # | Feature | Where |
| :- | :--- | :--- |
| 1 | **M-of-N post-quantum root**: up to five ML-DSA-65 root keys with a signing threshold (for example 2-of-3) | `bastione-vault` |
| 2 | **Quantum readiness registry**: a public contract that answers "is this treasury quantum-safe?" from the vault's own state | `bastione-registry` |
| 3 | **Time-boxed agent sessions**: an expiry time and per-category budgets on each agent policy | `bastione-policy` |
| 4 | **Paid calls with on-chain receipts**: an agent answers an HTTP 402 payment request and records the receipt hash in the same transaction | `bastione-vault`, `scripts/x402-demo.ts` |
| 5 | **Staged fleet upgrades**: multi-admin approval, a timelock and a canary vault that runs the new code first | `bastione-factory` |
| 6 | **Passkey signer**: a WebAuthn (secp256r1) passkey approves transfers in Hybrid mode | `bastione-vault` |
| 7 | **Network exposure scanner**: classify any list of Stellar addresses as exposed, hybrid or quantum-locked | workbench, `apps/web/src/lib/scanner.ts` |
| 8 | **Guardian freeze and recovery**: a separate ML-DSA key set that can freeze a vault and replace a lost root, after Quantum Lock too | `bastione-vault` |

Each vault also implements `CustomAccountInterface::__check_auth`, so it works as a Stellar smart account that authorizes other contracts' calls with Ed25519, an ML-DSA-65 threshold, or a passkey.

## What was verified, and how

| Check | Result |
| :--- | :--- |
| `cargo test` | 41 unit tests pass across the five contracts |
| `pnpm demo:e2e` on Stellar Testnet | all 14 steps pass against the deployed WASMs (transactions below) |
| `pnpm demo:x402` on Stellar Testnet | HTTP 402 round trip passes: pay through the vault, seller verifies the receipt on-chain, a reused proof is refused |
| Workbench build | `pnpm build:web` type-checks and builds |
| Workbench libraries | the frontend's own signing, digest, contract-call and scanner modules were driven against Testnet |
| Workbench UI | driven in Chrome on Testnet through the full flow: collapse and expand the sidebar, deploy, agent session, paid call, 2-of-2 root, guardians, Quantum Lock, freeze and recovery, attestation, fleet upgrade, scanner |

Not verified: the passkey flow has only been exercised with a locally built WebAuthn assertion (in the unit tests and the Testnet script), not with a physical authenticator; the contract path is the same in both cases. The wallet picker was tested only for the case where no extension is installed, because the automated browser has none; connecting Varial, xBull, Rabet and Hana is untested. The governed (canary) upgrade was verified by the Testnet script, not through the UI buttons.

### Testnet deployment

| Contract | ID / hash |
| :--- | :--- |
| `bastione-mldsa-verifier` | `CAKWYP4APCCAROMF24YYCMLLQYDOLFUCWVIDC6XQPU4EXSUFPBBWJ35Q` |
| `bastione-policy` | `CAWMULSL5J5UCSLUA23SUTAYDKUKRC77IZJ4BCUZ2E6XXVB7FVEHQK35` |
| `bastione-factory` | `CCL6XIB2VZN7X3P2IFWDUEKEWSHO63D5TWKKZOAEKIVTDKXQGY46YRVH` |
| `bastione-registry` | `CCGR4IBQ2G4AKQGWMXX54XB6K2JL2GTEGPSB5BCVXKZFMFEC2F66E7O3` |
| `bastione-vault` v1 WASM | `2d068d9e0e4f8e656fd978b97352b0e149defed1b1f5e81eb1448bf3cb5d416f` |
| `bastione-vault` v2 WASM | `e9c4e75a11e30afceaa6ecd4a310a5d8b2e3bab320683a13db7a5822c9b3b557` |

This factory has one admin and no timelock, with its vaults on v1, so both upgrade paths can be shown from the workbench.

### End-to-end Testnet run

`pnpm demo:e2e` executed every step below. The run used an earlier deployment of the same WASM hashes (factory `CD6KXOV6…MTKG`); the factory above is a fresh copy for the live demo. "Reverts" means the network refused a simulated call with that contract error.

| Step | Result | Transaction |
| :--- | :--- | :--- |
| Deploy Vault A and Vault B (`ExternalRef`) | both `version() == 1` | [`172f55e0`](https://stellar.expert/explorer/testnet/tx/172f55e086b5a82d929167c95dac0ac7258bd32850b6298cc4d2bdcea03c5155), [`b62cc719`](https://stellar.expert/explorer/testnet/tx/b62cc7195ef2c9609f8cdeb2c0a89cf9fd39555d39742375268ca0df90698dcb) |
| Agent session: 1 hour, caps, `general` and `api` budgets | policy stored | [`c82891d7`](https://stellar.expert/explorer/testnet/tx/c82891d7e00de2d8a1516df81239b9dcdbbe0e2904e35ad680ac61ddb227f610) |
| Agent sends 25 XLM | passes, 75 XLM left | [`3c8f3017`](https://stellar.expert/explorer/testnet/tx/3c8f30170f10430c9919b10438319350da6f52e72b6238af5bf134e22e858b44) |
| Agent tries 90 XLM | reverts `ExceedsDailyLimit` | simulation |
| Paid call, 4 XLM, category `api`, receipt recorded | receipt readable on-chain | [`3a6a8e4d`](https://stellar.expert/explorer/testnet/tx/3a6a8e4db0a7cc99391c9cb60003a4ba278388f627dba538d175a3d78ca1efd7) |
| Same receipt again / over the `api` budget / category `payroll` | reverts `ReceiptAlreadyRecorded` / `ExceedsCategoryBudget` / `CategoryNotAllowed` | simulation |
| Register a passkey, approve a 3 XLM transfer | WebAuthn assertion verified by `secp256r1_verify` | [`c6f56fd5`](https://stellar.expert/explorer/testnet/tx/c6f56fd5a7913758b023390e81c734a70ced5bd884e0c96503a1869635b61c17), [`8fa91f15`](https://stellar.expert/explorer/testnet/tx/8fa91f151d2a76087d5cfe7c350dd8e78d2eb378fb1aff2d37bb23ec4046c7fb) |
| Add two root keys, set threshold 2 | root is 2-of-3 | [`dbe78ad1`](https://stellar.expert/explorer/testnet/tx/dbe78ad1e1254bc54c7333ff51bd0a73ad7e2259d9a64d8a9cc601c5e3030d3f), [`90298fc0`](https://stellar.expert/explorer/testnet/tx/90298fc048d5e5ccb998e65415b8ff43ea015d50530b4314707072267e72700d), [`2964824b`](https://stellar.expert/explorer/testnet/tx/2964824bcf0679433e6bf66268e5acec711dd11d3f9d20bed12208a55c0dee0b) |
| Appoint 3 guardians, threshold 2 | stored | [`84a6debd`](https://stellar.expert/explorer/testnet/tx/84a6debd0f4a33ad0419ed0f76815a42bf08a40b8c9c7a9a3288df21d27142bf) |
| Registry attestation before the lock | hybrid; `is_quantum_safe == false` | [`d2ad1c7d`](https://stellar.expert/explorer/testnet/tx/d2ad1c7d75d1a58fc23c491bd2a155839dcb4c3e0aff8c70ff77177c7f4c78be) |
| Quantum Lock | classical signers revoked | [`bdee931b`](https://stellar.expert/explorer/testnet/tx/bdee931b176936b6277ed95c48d2b91705ad81b927e201dc47c7137d382618fc) |
| Ed25519 transfer / one ML-DSA signature / passkey | reverts `QuantumLocked` / `ThresholdNotMet` / `QuantumLocked` | simulation |
| 10 XLM transfer signed by root keys 0 and 2 | passes | [`f05f7b3d`](https://stellar.expert/explorer/testnet/tx/f05f7b3d10a19040c1519a314c8e0546c3a320d533bb08d5bda0ff5c2c05e74c) |
| Registry after the lock | `is_quantum_safe(A) == true`, `(B) == false` | [`48d30e28`](https://stellar.expert/explorer/testnet/tx/48d30e28ae91f85066cf2438e14e35ad2fa8622476da6123a48191f6986ce194) |
| One guardian freezes the vault | root and agent transfers revert `Frozen` | [`95919a4b`](https://stellar.expert/explorer/testnet/tx/95919a4bd6e06e4ef769a447160a9486feee97d003b2891569baf67d04e5effd) |
| Two guardians install a new root, then unfreeze | old key reverts `InvalidMldsaSignature`; new key moves funds | [`f1d99099`](https://stellar.expert/explorer/testnet/tx/f1d99099dc4e111837c72023ffb20ca423592cf710b652f310ed17328fc15a6a), [`9aa13114`](https://stellar.expert/explorer/testnet/tx/9aa1311456020976b3f9c0112f3be72f365c750289ac970dd4c716846e522b41), [`5b9e996f`](https://stellar.expert/explorer/testnet/tx/5b9e996f2f337e07da6110af1fb1b11b90f46fcaa2021109868e9849b06d777e) |
| Governance: 2 admins, 20 s timelock | `upgrade_fleet` reverts `GovernanceRequired` | [`435f55d5`](https://stellar.expert/explorer/testnet/tx/435f55d54c6d8f3106c915d789006ae920496e8f7e43bd74489181a3ebc82173) |
| Propose v2, second admin approves | canary before approval reverts `NotEnoughApprovals` | [`8079c271`](https://stellar.expert/explorer/testnet/tx/8079c271181fc2cc473ee5b0a3ee2c9a132bb175074e3d6b29ea6e4ba2c024f5), [`d77b585e`](https://stellar.expert/explorer/testnet/tx/d77b585e634253a421c7cfc8775c457b097027acef826de243769081b55377eb) |
| Canary upgrade of Vault A | A runs v2, B still runs v1 | [`df31df08`](https://stellar.expert/explorer/testnet/tx/df31df08be2848cd9c087365bae168a8b59fba43644025973dd788c721698e0a) |
| Execute after the timelock | early attempt reverts `TimelockNotElapsed`; then A and B both report `version() == 2` | [`fcf864ee`](https://stellar.expert/explorer/testnet/tx/fcf864ee2a42444358289f6a6a5fabf366fc3b962588a67746dae6bf29ad18d5) |

## How to run

### Quick start: the demo, no Rust needed

Prerequisites: Node.js 22.12+ and pnpm.

```bash
pnpm install && pnpm dev
```

Open http://localhost:5173 and press **Launch App**. The app talks to the Testnet deployment listed above, creates its demo keys in your browser and funds them from Friendbot, so there is nothing else to set up. Steps 1 to 11 of the workbench and the exposure scanner work this way.

Step 12 (upgrading the fleet) needs the factory's admin key, which is not in this repository. To run it, deploy your own copy with the full setup below.

### Full setup: build, test and deploy your own copy

Prerequisites: Rust 1.85+ with the `wasm32v1-none` target (`rustup target add wasm32v1-none`), Stellar CLI 30.1.0, Node.js 22.12+ and pnpm.

```bash
cargo test              # 41 contract unit tests
pnpm install
pnpm build:wasm         # all WASMs into ./wasm, including vault v1 and v2
pnpm deploy:testnet     # deploy to Testnet; writes apps/web/.env.local and deployments.testnet.json
pnpm dev                # landing page and workbench at http://localhost:5173
pnpm demo:e2e           # headless run of every feature on Testnet
pnpm demo:x402          # HTTP 402 paid-API round trip settled through a vault
```

`pnpm deploy:testnet` creates a throwaway Testnet admin identity (`bastione-admin`) in your Stellar CLI and funds it from Friendbot. `pnpm demo:e2e` and `pnpm demo:x402` read `deployments.testnet.json`, so run the deploy first.

`pnpm demo:e2e` finishes by putting the factory under two-admin governance, which a single admin cannot undo. Run `pnpm deploy:testnet` again for a fresh factory before a live demo.

`pnpm demo:agent` (`VAULT_ADDRESS=C… AGENT_SECRET=S… MERCHANT=G… AMOUNT=25`) sends one agent transfer from the command line.

### Environment variables

None are required. `apps/web/.env.local` (gitignored, written by `pnpm deploy:testnet`) overrides the built-in Testnet deployment:

| Variable | Meaning |
| :--- | :--- |
| `VITE_VERIFIER_ID`, `VITE_POLICY_ID`, `VITE_FACTORY_ID`, `VITE_REGISTRY_ID` | contract IDs |
| `VITE_VAULT_WASM_V1_HASH`, `VITE_VAULT_WASM_V2_HASH` | vault code hashes used by the upgrade step |
| `VITE_ADMIN_ADDRESS` | the factory admin's public address |
| `VITE_DEMO_ADMIN_SECRET` | the throwaway Testnet admin key for step 12. Never put a real key here: it is bundled into the page. |
| `VITE_RPC_URL`, `VITE_HORIZON_URL`, `VITE_FRIENDBOT_URL`, `VITE_NETWORK_PASSPHRASE`, `VITE_NETWORK_NAME`, `VITE_EXPLORER_URL` | network endpoints; default to Stellar Testnet |

### Workbench

`apps/web` is a Vite, React 19, TypeScript and Tailwind v4 app: a landing page with a **Launch App** button, and a workbench built around a sidebar.

- **Sidebar:** five topic pages, each stacking its related steps: Vaults (1 to 3), Agents (4 to 5), Signers (6 to 8), Lock and recovery (9 to 10) and Fleet (11 to 12), plus an Overview and the Exposure scanner. Each entry shows how many of its steps are done. It collapses to an icon rail with hover labels (the choice is remembered), and becomes a drawer below 1024 px. Its foot shows the live Testnet ledger number and the selected vault.
- **Overview:** the demo accounts, progress across the twelve steps, and the deployed contract IDs.
- **Exposure scanner:** paste addresses and get an exposed / hybrid / quantum-locked breakdown.

A vault inspector and a transaction feed with explorer links stay beside the steps. Buttons labelled "Try…" simulate a call that should fail and show the contract error the network returns.

**Wallet:** the Ed25519 root is a built-in demo key by default. "Connect wallet" in the sidebar opens a picker that lists Varial (formerly Freighter), xBull, Rabet and Hana, shows which are installed in this browser, and offers Connect or an install link. A connected wallet becomes the root and signs deployments, Hybrid-mode root actions and Quantum Lock. ML-DSA-65 keys and the agent key stay in the browser: no Stellar wallet signs ML-DSA, and an agent signs unattended. Vaults are remembered per root account.

Demo keys are generated in the browser and kept in `localStorage`. The deploy script writes a throwaway Testnet admin key to the gitignored `apps/web/.env.local`. Do not use real keys.

## Architecture

```mermaid
flowchart TB
    Factory["bastione-factory\nstable + canary executable refs\ngoverned upgrades"]
    VA["Org Vault A\nExternalRef -> vault WASM"]
    VB["Org Vault B\nExternalRef -> vault WASM"]
    Verifier["bastione-mldsa-verifier\nml_dsa_65_verify"]
    Policy["bastione-policy\ncaps, allowlist, expiry, category budgets"]
    Registry["bastione-registry\nattest / is_quantum_safe"]
    Token["Stellar Asset Contract\nXLM / USDC / RWA"]

    Factory -- "deploy_vault, set_channel" --> VA
    Factory -- "deploy_vault" --> VB
    VA -- "verify each ML-DSA-65 signature" --> Verifier
    VA -- "enforce_spend" --> Policy
    VA -- "transfer" --> Token
    Registry -- "is_vault" --> Factory
    Registry -- "get_status" --> VA
```

### `bastione-vault`

Control modes: `Hybrid` (Ed25519 root, passkey, or ML-DSA-65 threshold) and `QuantumLocked` (ML-DSA-65 threshold only; irreversible).

- **Root actions** take `sigs: Vec<MlDsaSig>`, where each entry is `{ key_index, signature }`. An empty list means "the Ed25519 root signs this transaction" and reverts with `QuantumLocked` after the lock. Otherwise the vault needs valid signatures from at least `root_threshold` distinct keys; indices must be strictly increasing, so one key cannot be counted twice.
- **Key set:** `add_root_key`, `set_root_threshold` (up to 5 keys).
- **Guardians:** `set_guardians(keys, threshold)`; `freeze` needs one guardian; `unfreeze` and `guardian_recover(new_root_pk)` need the guardian threshold. Recovery runs only while frozen and leaves a 1-of-1 root. A frozen vault refuses every transfer, agent spend and `__check_auth`.
- **Passkey:** `set_passkey(pubkey)`, `execute_passkey_transfer(token, to, amount, assertion)`. The vault checks that `clientDataJSON` is a `webauthn.get` assertion whose challenge is the base64url transfer digest, that the user-present flag is set, and that the secp256r1 signature covers `authenticatorData || sha256(clientDataJSON)`. Quantum Lock deletes the passkey.
- **Agents:** `add_agent(agent, daily_limit, per_tx_limit, allowlist, valid_until, categories, sigs)`, `revoke_agent`, `execute_agent_transfer` (category `general`), and `execute_agent_payment(agent, token, to, amount, category, receipt_hash)`, which stores a `Receipt` under the hash and refuses a hash it has seen (`ReceiptAlreadyRecorded`).
- **Transfers:** `execute_root_transfer(token, to, amount, sigs)`.
- **Release channel:** `set_channel(tag)`, callable only by the factory, repoints the vault at another of the factory's executable reference entries.
- **Views:** `get_status`, `get_root_key_hashes`, `get_guardian_hashes`, `get_agent_policy`, `get_receipt`, and a `*_digest` view for every signed action.

**Signed action digests** (shared with `apps/web/src/lib/digest.ts`):

```text
sha256(utf8("bastione:v1|" + action + "|" + vault + "|" + args… + "|" + nonce))

root_transfer      …|token|to|amount|nonce        passkey_transfer   …|token|to|amount|nonce
add_agent          …|agent|daily|per_tx|allowlist,csv|valid_until|name:limit,csv|nonce
revoke_agent       …|agent|nonce                  set_root_threshold …|threshold|nonce
add_root_key       …|hex(sha256(pk))|nonce        set_passkey        …|hex(sha256(pubkey))|nonce
set_guardians      …|hex(sha256(pk)),csv|threshold|nonce
freeze / unfreeze  …|nonce                        guardian_recover   …|hex(sha256(pk))|nonce
```

Every accepted ML-DSA, guardian or passkey authorization increments the vault nonce, so a signature cannot be replayed.

**Error codes:** `1 InvalidMldsaKeyLength` `2 InvalidEd25519Root` `3 QuantumLocked` `4 AlreadyQuantumLocked` `5 InvalidMldsaSignature` `6 InvalidAmount` `7 PolicyCallFailed` `8 TooManyAgents` · policy mirror `10 PolicyNotFound` `11 AgentRevoked` `12 ExceedsPerTxLimit` `13 ExceedsDailyLimit` `14 RecipientNotAllowed` `15 PolicyInvalidAmount` `16 InvalidLimit` `17 AllowlistTooLarge` `18 SessionExpired` `19 CategoryNotAllowed` `20 ExceedsCategoryBudget` `21 InvalidExpiry` `22 TooManyCategories` · keys `30 ThresholdNotMet` `31 InvalidThreshold` `32 TooManyKeys` `33 DuplicateKey` `34 UnknownKeyIndex` `35 SignaturesNotSorted` `36 Frozen` `37 NotFrozen` `38 NoGuardians` · `40 NoPasskey` `41 InvalidWebAuthn` `42 ReceiptAlreadyRecorded`.

### `bastione-policy`

One `PolicyState` per `(vault, agent)`; every change needs `vault.require_auth()`.

- `set_policy(vault, agent, daily_limit, per_tx_limit, allowlist, valid_until, categories)`: `valid_until` is a ledger timestamp (`0` = no expiry); `categories` is a list of `{ name, limit }` budgets (empty = any category).
- `enforce_spend(vault, agent, recipient, amount, category)` checks, in order: active, session not expired, per-transaction cap, allowlist, category budget, daily cap. The 24h window resets the daily and category spend together.
- `revoke_agent`, and the views `get_policy`, `has_policy`, `remaining`, `is_allowed`.

### `bastione-factory`

- `deploy_vault(salt, ed25519_root, mldsa_root_pk)` is permissionless and records the vault (`is_vault`, `list_vaults`).
- **Direct path:** `upgrade_fleet(new_wasm_hash)`, while the factory has an approval threshold of 1 and no timelock.
- **Governed path:** `configure_governance(caller, admins, threshold, timelock_secs)`, then `propose_upgrade` (publishes the hash on the `bastione-vault-canary` entry), `approve_upgrade`, `canary_upgrade(vault)` (allowed during the timelock), `execute_upgrade` (needs the threshold and an elapsed timelock; canaries return to the stable channel), `cancel_upgrade`.
- Once the threshold is above 1, `configure_governance` is closed: one admin cannot loosen it. Changing governance after that is not implemented.

### `bastione-registry`

- `attest(vault)`: anyone may call it, but only for vaults the trusted factory deployed. It stores what the vault's `get_status()` reports plus the WASM hash the vault resolves to.
- `is_quantum_safe(address)`: a live read. True only for a factory vault that reports Quantum Lock at call time. Any other address, including an ordinary account, is false.
- `get_attestation`, `is_bastione_vault`, `list_attested`, `count`.

The registry reports what the vault's code enforces. It makes no claim about who holds the keys.

### `bastione-mldsa-verifier`

`verify(payload, key_data, sig_data) -> bool` (ML-DSA-65, OpenZeppelin `Verifier`-compatible) and `verify_with_level(level, …, context)` for ML-DSA-44/65/87. The host function traps on an invalid signature, so `verify` returns `true` or reverts; the vault calls it through `try_invoke_contract`.

## Limits and honest notes

- **Testnet demo, unaudited.** The contracts have unit tests and a Testnet run, not a security review.
- **Paid calls are x402-style.** `scripts/x402-demo.ts` follows the HTTP 402 request and `X-PAYMENT` response shape and settles through the vault contract. It is not connected to an x402 facilitator service.
- **Passkeys are classical.** They are offered for convenience in Hybrid mode and are removed by Quantum Lock.
- **Unit tests for the factory use a stand-in vault WASM** whose `set_channel` does nothing, so they cover the governance rules. The real executable switch of a canary vault is checked on Testnet by `pnpm demo:e2e`.
- **The scanner** judges only what it can read: accounts are Ed25519, Bastione vaults are read through the registry, and every other contract is reported as unknown.
- **Wallet connections are untested with real extensions.** The built-in demo key is the tested path.
- **Testnet is reset from time to time.** After a reset the contract IDs above stop existing; run `pnpm deploy:testnet` for a new deployment.
- **Demo guardians and extra root keys live in one browser.** In practice each key belongs to a different person or institution.

## Repository layout

```text
Bastione/
├── contracts/
│   ├── mldsa-verifier/        Protocol 30 ML-DSA-44/65/87 verifier
│   ├── bastione-policy/       agent caps, allowlist, session expiry, category budgets
│   ├── bastione-vault/        hybrid vault: threshold root, guardians, passkey, receipts
│   ├── bastione-factory/      Protocol 28 factory: direct and governed canary upgrades
│   └── bastione-registry/     quantum readiness attestations
├── apps/web/                  landing page and workbench
├── scripts/
│   ├── build-wasm.sh          build every WASM, including vault v1 and v2
│   ├── deploy-testnet.sh      one-command Testnet deployment
│   ├── e2e-demo.ts            headless run of every feature
│   ├── x402-demo.ts           HTTP 402 paid-API round trip
│   └── agent-demo.ts          single agent transfer from the command line
├── SPEC.md                    original design specification
└── deployments.testnet.json   current Testnet contract IDs (no secrets)
```

## License

MIT
