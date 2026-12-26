# Bastione

[![Stellar Hacks: Full Orbit](https://img.shields.io/badge/Stellar%20Hacks-Full%20Orbit%202026-d4f24a)](#for-the-judges)
[![CI](https://github.com/mrnetwork0001/Bastione/actions/workflows/ci.yml/badge.svg)](https://github.com/mrnetwork0001/Bastione/actions/workflows/ci.yml)
[![LIVE on Stellar Testnet](https://img.shields.io/badge/LIVE-Stellar%20Testnet%20%C2%B7%205%20contracts-2ea44f)](#what-runs-live)
[![ML-DSA-65 verified on-chain](https://img.shields.io/badge/ML--DSA--65-verified%20on--chain%20(Protocol%2030)-d4f24a)](#every-stellar-feature-it-uses)
[![contract tests](https://img.shields.io/badge/contract%20tests-41%20of%2041%20pass-2ea44f)](#measured)
[![end-to-end transactions](https://img.shields.io/badge/end--to--end%20txs-24%20of%2024%20succeeded-2ea44f)](#measured)
[![expected refusals](https://img.shields.io/badge/expected%20refusals-15%20of%2015-2ea44f)](#measured)
[![live Testnet checks](https://img.shields.io/badge/live%20Testnet%20checks-38%20of%2038-2ea44f)](#check-it-yourself-in-90-seconds)

**Bastione is a treasury vault for organizations holding tokenized assets and stablecoins on Stellar: its root key is post-quantum, its AI agents spend only inside an on-chain budget, and one transaction upgrades every vault in the fleet.**

Every Stellar account today is controlled by an Ed25519 key, and a large enough quantum computer running Shor's algorithm could derive that key from the public address. Tokenized funds and treasuries on Stellar grew from about **$785 million to more than $5 billion during 2026** ([Stellar Hacks: Full Orbit brief](https://dorahacks.io/hackathon/stellar-hacks-full-orbit)). Protocol 30 added native ML-DSA signature checks, but a treasury still needs somewhere to use them: a wallet that can retire its classical keys, keep its agents on a budget and recover from a lost key.

> **What it means for a treasury team**
>
> A fund administrator deploys a vault and moves the fund's USDC into it. They give the billing agent a one-hour session: 100 XLM a day, 90 per payment, 10 for API calls, only to listed recipients. The agent pays invoices and paid APIs on its own; a payment over 90 XLM, a 101st XLM in a day or an unlisted recipient is refused by the contract, not by the agent's code. When the team is ready, they press **Quantum Lock**: from then on no Ed25519 key, not even the original root, can move a cent. Every payment needs two of their three ML-DSA-65 keys. If a key is stolen, one guardian freezes the vault at once; two of the three install a new root and lift the freeze.

**[Live app: bastione.vercel.app](https://bastione.vercel.app/)** · [Run it locally](#run-it-yourself) · [Check every number](#check-it-yourself-in-90-seconds) · [For judges](#for-the-judges) · [What is not real](#what-is-real-and-what-is-not) · **[Demo video (3 min)](https://www.youtube.com/watch?v=uFP71VsC3ms)**

| | |
| :--- | :--- |
| **Use it now** | **https://bastione.vercel.app/** → **Launch App**, on Stellar Testnet. Or run it locally: `pnpm install && pnpm dev`, then http://localhost:5173. No wallet, no keys, no environment variables. |
| **For judges** | [Judged on → where to see it](#for-the-judges), and `pnpm verify:testnet` re-checks every on-chain claim in this file with no keys. |
| **Demo video** | [Watch on YouTube](https://www.youtube.com/watch?v=uFP71VsC3ms): a 3-minute film recorded on the live app on Testnet. |
| **Built for** | Teams that hold tokenized funds, treasuries or stablecoins on Stellar and want delegated, budgeted spending without a single classical point of failure. |

![Bastione landing page](docs/images/landing.png)

## What only Bastione does

- **Retires classical keys for good, on-chain.** `quantum_lock` permanently disables the Ed25519 root and deletes the passkey; after it, a classical-key transfer reverts with `QuantumLocked`. (5 of 5 locked vaults on the live factory refuse it today; read on 25 Dec 2026.)
- **An M-of-N post-quantum root.** Up to five ML-DSA-65 keys with a threshold; each signature is checked by the native `ml_dsa_65_verify` host function, and one key cannot be counted twice. (On Testnet a 2-of-3 root moved funds with keys 0 and 2; a one-signature attempt reverted `ThresholdNotMet`.)
- **Agents on a contract-enforced budget.** Daily cap, per-payment cap, recipient allowlist, session expiry and per-category budgets live in a separate policy contract that the vault calls before every agent payment. (4 policy refusals asserted on Testnet: `ExceedsDailyLimit`, `ReceiptAlreadyRecorded`, `ExceedsCategoryBudget`, `CategoryNotAllowed`.)
- **Paid API calls that leave a receipt on-chain.** The agent answers an HTTP 402 request by paying through the vault, which stores the receipt hash in the same transaction and refuses the same receipt twice. (Fee 0.0317 XLM; replay refused.)
- **One transaction upgrades the whole fleet.** Every vault runs code through a Protocol 28 `ExternalRef`; the factory repoints one entry. A governed mode adds admin approvals, a timelock and a canary vault. (Canary ran v2 while the other vault stayed on v1; then both reported `version() == 2`.)
- **Guardian freeze and recovery that still work after the lock.** One guardian can freeze; two of three install a new ML-DSA root. (The old key then reverted `InvalidMldsaSignature`; the new key moved funds.)
- **A public "is this treasury quantum-safe?" check.** The registry reads the vault's own state live, so any app can ask before it trusts a counterparty. (Registry and vault agree for 5 of 5 vaults.)

## Measured

Produced by [`scripts/evidence/stats.mjs`](scripts/evidence/stats.mjs) (read-only); raw output in [`docs/evidence/testnet.json`](docs/evidence/testnet.json), read on **25 Dec 2026 at 19:46 UTC**. The end-to-end figures cover the 24 transactions `pnpm demo:e2e` sent on 20 Dec 2026 ([list](docs/evidence/e2e-transactions.json)); simulations and the workbench's own transactions are excluded.

| What | Measured |
| :--- | :--- |
| Contract unit tests | **41 of 41 pass** (verifier 5, policy 10, vault 15, factory 8, registry 3); run by CI on every push |
| End-to-end run on Testnet | **24 of 24 transactions succeeded**, 08:41:26 → 08:44:16 UTC on 20 Dec 2026 |
| Expected refusals in that run | **15 of 15 reverted with the expected contract error** (simulated; listed in [`scripts/e2e-demo.ts`](scripts/e2e-demo.ts)) |
| Fees, all 24 transactions | median **0.0035 XLM**, p90 0.2237, max 0.4474, total 1.392 XLM |
| Fees, day-to-day actions | agent payment 0.0011 · ML-DSA-65 2-of-2 transfer 0.0026 · paid call with receipt 0.0317 · Quantum Lock 0.0006 · fleet upgrade 0.0010 XLM |
| Fees, setup actions | deploy a vault 0.2237 · add a root key about 0.149 · appoint 3 guardians 0.4474 XLM. These write new ledger entries, which carries storage rent; it is paid once per vault. |
| Vault code size | **34,749 bytes** (v1 and v2) |
| ML-DSA-65 key and signature | 1,952-byte public key, 3,309-byte signature (FIPS 204, level 3) |
| Live fleet on the current factory | **5 vaults**, all deployed by our own test runs: 5 quantum-locked, 5 with guardians, 5 with an agent, all on v1; 3 attested in the registry |
| Classical key after Quantum Lock (live) | **5 of 5 locked vaults refuse** a 1 XLM Ed25519 transfer with error 3 `QuantumLocked` |
| Keyless re-check of this README | **38 of 38 pass** ([`verify-testnet.mjs`](scripts/evidence/verify-testnet.mjs), daily in CI) |

Not measured: confirmation latency, and any use by anyone outside the team.

## Every Stellar feature it uses

| Feature | What Bastione does with it | Where in the code |
| :--- | :--- | :--- |
| ML-DSA-44/65/87 host functions (Protocol 30, CAP-0087) | Checks each root and guardian signature natively | `verify_with_level`, `verify_65` in [`mldsa-verifier/src/lib.rs`](contracts/mldsa-verifier/src/lib.rs); called by `verify_mldsa` in [`bastione-vault/src/lib.rs`](contracts/bastione-vault/src/lib.rs) |
| `try_invoke_contract` | Turns the verifier's trap on a bad signature into a typed error instead of a failed transaction | `verify_mldsa` in [`bastione-vault/src/lib.rs`](contracts/bastione-vault/src/lib.rs) |
| Executable references, `ContractExecutable::ExternalRef` (Protocol 28, CAP-0085) | Every vault runs the code one factory entry points at; one update moves the fleet | `deploy_vault`, `upgrade_fleet`, `set_stable` in [`bastione-factory/src/lib.rs`](contracts/bastione-factory/src/lib.rs) |
| `update_current_contract` | Moves a single vault to the canary entry and back | `set_channel` in [`bastione-vault/src/lib.rs`](contracts/bastione-vault/src/lib.rs); `canary_upgrade` in the factory |
| `CustomAccountInterface::__check_auth` | The vault is a smart account: Ed25519, an ML-DSA-65 threshold or a passkey can authorize calls to other contracts | `__check_auth` in [`bastione-vault/src/lib.rs`](contracts/bastione-vault/src/lib.rs) |
| `secp256r1_verify` | Checks a WebAuthn passkey assertion over the transfer digest | `verify_passkey`, `execute_passkey_transfer` in [`bastione-vault/src/lib.rs`](contracts/bastione-vault/src/lib.rs); `signWithPasskey` in [`passkey.ts`](apps/web/src/lib/passkey.ts) |
| Stellar Asset Contract | Moves XLM (or any SAC token) out of the vault | `execute_root_transfer`, `execute_agent_payment` in [`bastione-vault/src/lib.rs`](contracts/bastione-vault/src/lib.rs) |
| Cross-contract calls | The vault asks the policy contract before every agent spend | `enforce_spend` in [`bastione-policy/src/lib.rs`](contracts/bastione-policy/src/lib.rs) |
| x402-style HTTP 402 payments | An agent pays a 402 request through the vault; the server checks the receipt on-chain | [`scripts/x402-demo.ts`](scripts/x402-demo.ts); `execute_agent_payment`, `get_receipt` in the vault; `receiptHash` in [`digest.ts`](apps/web/src/lib/digest.ts) |
| Soroban RPC simulation | The workbench shows the exact contract error a refused call would revert with, without sending it | `expectRevert` in [`stellar.ts`](apps/web/src/lib/stellar.ts) |
| Varial (formerly Freighter), xBull, Rabet, Hana | Optional browser wallet as the Ed25519 root | `detectWallets`, `connectWallet` in [`wallet.ts`](apps/web/src/lib/wallet.ts) |
| Friendbot | Funds the demo accounts so the workbench needs no setup | `fundWithFriendbot` in [`stellar.ts`](apps/web/src/lib/stellar.ts) |

## Check it yourself in 90 seconds

1. **In the app:** open https://bastione.vercel.app/ (or run `pnpm install && pnpm dev` and open http://localhost:5173), press **Launch App**, then **Fund** and **Deploy Vault A**. On the **Agents** page press **Add agent and set policy**, then **Send** (25 XLM goes through) and **Try 90 XLM** (the network refuses it with `ExceedsDailyLimit`). Optional: on the **Lock and recovery** page press **Quantum Lock**; after that a classical Ed25519 signature is refused with `QuantumLocked`. No wallet, no sign-up.
2. **Re-check every on-chain claim:** `pnpm verify:testnet` confirms the four contract instances exist, both versions of the vault code are uploaded, every vault runs the code the factory points at, every locked vault refuses the classical key, all 24 end-to-end transactions succeeded, and that this README and the app list the same contract IDs. It prints one line per check and exits non-zero on any failure.
3. **Look at one transaction on a public explorer:** the Quantum Lock, [`bdee931b…`](https://stellar.expert/explorer/testnet/tx/bdee931b176936b6277ed95c48d2b91705ad81b927e201dc47c7137d382618fc), and the 2-of-2 ML-DSA-65 transfer after it, [`f05f7b3d…`](https://stellar.expert/explorer/testnet/tx/f05f7b3d10a19040c1519a314c8e0546c3a320d533bb08d5bda0ff5c2c05e74c).

Needs Node.js 22+ and pnpm; no keys. CI runs step 2 on every push and every day.

## For the judges

| Judged on | Where to see it |
| :--- | :--- |
| **Working product** (30): does it build, run and do what the README says? | [Run it yourself](#run-it-yourself) in one command; [Measured](#measured); `pnpm verify:testnet`; the [CI runs](https://github.com/mrnetwork0001/Bastione/actions/workflows/ci.yml); [What is real and what is not](#what-is-real-and-what-is-not) |
| **Innovation** (25): new for Stellar, or a real twist? | [What only Bastione does](#what-only-bastione-does); [Every Stellar feature it uses](#every-stellar-feature-it-uses): Protocol 30 ML-DSA, Protocol 28 executable references and x402-style payments in one vault |
| **Market fit** (25): who is it for, would they use it? | [The problem](#the-problem); the "What it means" box above; [Who it is for](#who-it-is-for), four segments, each matched to the feature it needs; [Business model](#business-model) with proposed pricing; [Path to production](#path-to-production). No users yet; outside testers' feedback is in [Traction](#traction). |
| **Code quality** (20): would another developer trust it? | 41 contract tests; [How it works](#how-it-works) with every entrypoint and error code; signed-action digests defined once per side ([`lib.rs`](contracts/bastione-vault/src/lib.rs) `d_*`, [`digest.ts`](apps/web/src/lib/digest.ts)); [`AGENTS.md`](AGENTS.md) |

## Status

| Part | Status |
| :--- | :--- |
| Five Soroban contracts | ✅ built, 41 unit tests, deployed to Testnet |
| End-to-end run of every feature on Testnet | ✅ `pnpm demo:e2e`, 24 of 24 transactions |
| HTTP 402 paid-API round trip | ✅ `pnpm demo:x402` on Testnet |
| Workbench (landing page + 12-step app) | ✅ clicked through in Chrome on Testnet from a fresh clone, last on 25 Dec 2026: 10 of 12 steps (the passkey step needs a person at a real authenticator, which an automated browser does not have; the fleet upgrade needs the admin key) |
| Keyless verifier and CI | ✅ green |
| Passkey with a physical authenticator | ✅ registered and approved a 3 XLM transfer from Chrome on a Mac on 26 Dec 2026: [`6fe437fe…`](https://stellar.expert/explorer/testnet/tx/6fe437fee9fbe48c795dfe31ecd08a78fca506601d5fa22f88e9e7eeff726e51), [`48e569c4…`](https://stellar.expert/explorer/testnet/tx/48e569c4a1754b14d26e526afbefeb032f0587804459341d65a51668011f189b) |
| Browser wallets (Varial, xBull, Rabet, Hana) | ⚠️ Varial connected and signed on Testnet on 26 Dec 2026; xBull, Rabet and Hana are untested |
| Governed (canary) upgrade from the workbench buttons | ✅ clicked through on a separate fresh deployment (needs its own admin key, so not on the public one) |
| Hosted demo | ✅ https://bastione.vercel.app/, the same build as the repo; every workbench step 1 to 11 and the scanner passed on it on 26 Dec 2026 |
| Demo video | ✅ [on YouTube](https://www.youtube.com/watch?v=uFP71VsC3ms) |
| Mainnet, security audit | ❌ not yet |

## Traction

**No users, partners or pilots yet.** Most vaults on the factory were deployed by our own tests and demo runs. Since the hosted app went live on 26 Dec 2026 we have asked people to try it and report back. Every response is below, quoted with permission, including the negatives.

Nine outside testers so far, all received on 26 Dec 2026 after they tried the hosted app. Ratings only where the tester gave one.

| Tester | Rating | In their words |
| :--- | :--- | :--- |
| Kalu | 9/10 | "Blockchain-enforced spending limits are especially compelling because teams can delegate payments without giving agents unrestricted control over their treasury." Ran Vault A, the 25 XLM agent transfer (75 XLM left in the daily budget), the 90 XLM attempt (`ExceedsDailyLimit`) and Quantum Lock (classical signature then refused with `QuantumLocked`). |
| King | | "The 25 XLM transfer worked, and seeing the 90 XLM attempt rejected made the concept immediately clear. I'd use this for managing a DAO treasury." |
| Nessa | | "The interface looks professional. I was initially unsure where to configure the agent's spending policy, but everything made sense afterward." |
| Sandra | | "I like that I didn't need a wallet or an account to explore the platform. The onboarding could be slightly more beginner-friendly." |
| Grace | | "Quantum Lock is an interesting feature. I'd love to see more guidance around key recovery before permanently disabling classical signers." |
| Emeka | | "The on-chain spending restrictions are probably my favorite feature. Giving AI agents controlled access to funds without exposing the treasury's root key solves a genuine problem." |
| Emmanuel | | "The transaction feed and explorer links add credibility to the demonstration. I would consider this for a Web3 project's operational treasury." |
| Ayomide | | "The daily spending limit is practical, especially for autonomous agents paying for APIs and other services. I'd also like to see USDC payment examples." |
| Ade | | "The concept is strong, and the dashboard is well organized. I'd want to see independent smart contract audits before trusting it with real institutional funds." |

**Who said they would use it:** King (a DAO treasury) and Emmanuel (a Web3 project's operating treasury). These are statements, not pilots.

What testers asked us to fix, and what we did:

| Feedback | What we did |
| :--- | :--- |
| Kalu: the steps should say to press **Add agent and set policy** first, and **Quantum Lock** is on **Lock and recovery**, not **Signers** | Fixed in the [90-second check](#check-it-yourself-in-90-seconds) and the tester message |
| Nessa and Sandra: unsure where to set the agent's policy; onboarding could be friendlier | The agent-spend step now says which button to press and what it sets, instead of "Add an agent in step 4 first" ([`TreasurySteps.tsx`](apps/web/src/components/TreasurySteps.tsx)) |
| Grace: more guidance on recovery before disabling classical signers | Quantum Lock now shows a recovery checklist first, read live from the vault: how many ML-DSA root keys and how many are needed, whether a spare key exists, and whether guardians can install a new root ([`KeySteps.tsx`](apps/web/src/components/KeySteps.tsx)) |
| Ayomide: USDC payment examples | ⏳ Open. The vault's transfer calls take any Stellar asset contract, but the demo only uses XLM, because Friendbot hands out XLM only |
| Ade: an independent audit before real institutional funds | ⏳ Open; item 1 in [Path to production](#path-to-production) |

Testers report their own results; we did not receive their vault addresses, so their transactions are not linked here. The segments we will approach first are in [Who it is for](#who-it-is-for).

## Who it is for

The first users we will approach, in order. **None of them is a user yet;** this is our go-to-market plan, not traction.

| Segment | What they hold on Stellar | What hurts today | The Bastione feature that answers it |
| :--- | :--- | :--- | :--- |
| **1. Tokenized fund issuers and their transfer agents** | Fund-token issuer and treasury accounts behind the more than $5 billion in tokenized funds and treasuries ([brief](https://dorahacks.io/hackathon/stellar-hacks-full-orbit)) | One Ed25519 key per account; a long-lived asset base that must outlast the arrival of quantum attacks | **Quantum Lock** with 2-of-3 ML-DSA-65 root keys; guardian freeze and recovery; registry attestation they can show an auditor |
| **2. Payment companies and anchors with stablecoin float** | USDC and other stablecoin float used for cross-border payouts | Operations staff and scripts share hot keys to pay suppliers and fees | **Agent sessions** with daily, per-payment and per-category caps and a recipient list, enforced by the contract |
| **3. AI-agent builders paying for APIs** | Small balances agents spend on paid APIs over x402 and MPP, both live on mainnet in 2026 ([brief](https://dorahacks.io/hackathon/stellar-hacks-full-orbit)) | Giving an agent a raw key means a bug or a prompt injection can drain it | **Budgeted agent spending**, single-use payment receipts and per-category budgets (`pnpm demo:x402`) |
| **4. Foundations, DAOs and grant programmes** | Ecosystem and grant treasuries | Several signers, many accounts, and contracts that must be patched one by one | **Multi-admin governed fleet upgrades** with a timelock and a canary; one dashboard for every vault |

How we reach them: the Stellar developer channels and the Stellar Community Fund first (segments 3 and 4 can start on Testnet today, unpaid), then design-partner pilots with segment 1 and 2 teams once the audit in [Path to production](#path-to-production) is done.

## The problem

- **Quantum exposure.** Every Stellar G-address is an Ed25519 key. Protocol 30 shipped post-quantum signature verification, but an account cannot switch its own signature scheme; the assets have to move to a contract that checks the new signatures.
- **Operational key risk.** Agents now pay invoices and APIs on Stellar (x402 and MPP went live on mainnet in 2026, per the [hackathon brief](https://dorahacks.io/hackathon/stellar-hacks-full-orbit)). Handing an agent the treasury key makes every automation a single point of failure.
- **Fleet maintenance.** A firm with many treasury accounts has to patch each contract separately, and for a while runs mixed versions.

The size of the asset base comes from the same brief: tokenized funds and treasuries on Stellar passed $5 billion in 2026, up from about $785 million.

## What it does

| The treasury team does | The contracts do |
| :--- | :--- |
| Deploys a vault from the factory | Creates an `ExternalRef` vault with an Ed25519 root and an ML-DSA-65 root (Hybrid mode) |
| Gives an agent a session | Stores caps, allowlist, expiry and category budgets in the policy contract |
| The agent pays | The vault asks the policy contract, then transfers; anything outside the policy reverts |
| Adds root keys and a threshold | Requires that many distinct ML-DSA-65 signatures on every root action |
| Appoints guardians | Lets one guardian freeze and a quorum replace the root |
| Presses Quantum Lock | Disables the Ed25519 root and deletes the passkey; only ML-DSA-65 signatures act from then on |
| Upgrades the fleet | Repoints the shared executable; every vault runs the new code |

![Agents page: a 25 XLM payment passes, 90 XLM and a replayed receipt are refused](docs/images/agents.png)
*Agents: the session policy, the spend against it, and the network's refusals in the transaction feed.*

![Lock and recovery page after Quantum Lock](docs/images/quantum-lock.png)
*After Quantum Lock: the Ed25519 key and a one-signature transfer are refused; two ML-DSA-65 signatures move funds.*

![Workbench overview](docs/images/overview.png)
*Overview: demo accounts, progress through the twelve steps, and the deployed contract IDs.*

![Exposure scanner](docs/images/scanner.png)
*Exposure scanner: three Ed25519 accounts are exposed, the locked vault is not.*

## What runs live

All on Stellar Testnet. The same IDs are built into [`apps/web/src/config.ts`](apps/web/src/config.ts) and listed in [`deployments.testnet.json`](deployments.testnet.json).

| Contract | ID / hash |
| :--- | :--- |
| `bastione-mldsa-verifier` | [`CAKWYP4APCCAROMF24YYCMLLQYDOLFUCWVIDC6XQPU4EXSUFPBBWJ35Q`](https://stellar.expert/explorer/testnet/contract/CAKWYP4APCCAROMF24YYCMLLQYDOLFUCWVIDC6XQPU4EXSUFPBBWJ35Q) |
| `bastione-policy` | [`CAWMULSL5J5UCSLUA23SUTAYDKUKRC77IZJ4BCUZ2E6XXVB7FVEHQK35`](https://stellar.expert/explorer/testnet/contract/CAWMULSL5J5UCSLUA23SUTAYDKUKRC77IZJ4BCUZ2E6XXVB7FVEHQK35) |
| `bastione-factory` | [`CCL6XIB2VZN7X3P2IFWDUEKEWSHO63D5TWKKZOAEKIVTDKXQGY46YRVH`](https://stellar.expert/explorer/testnet/contract/CCL6XIB2VZN7X3P2IFWDUEKEWSHO63D5TWKKZOAEKIVTDKXQGY46YRVH) |
| `bastione-registry` | [`CCGR4IBQ2G4AKQGWMXX54XB6K2JL2GTEGPSB5BCVXKZFMFEC2F66E7O3`](https://stellar.expert/explorer/testnet/contract/CCGR4IBQ2G4AKQGWMXX54XB6K2JL2GTEGPSB5BCVXKZFMFEC2F66E7O3) |
| `bastione-vault` v1 WASM | `2d068d9e0e4f8e656fd978b97352b0e149defed1b1f5e81eb1448bf3cb5d416f` |
| `bastione-vault` v2 WASM | `e9c4e75a11e30afceaa6ecd4a310a5d8b2e3bab320683a13db7a5822c9b3b557` |

This factory has one admin and no timelock, with its vaults on v1, so both upgrade paths can be shown.

### End-to-end run

`pnpm demo:e2e` sent these on 20 Dec 2026, against an earlier deployment of the same vault WASM hashes (factory `CD6KXOV6…MTKG`). "Reverts" means the network refused a simulated call with that contract error.

| Step | Result | Transaction |
| :--- | :--- | :--- |
| Deploy Vault A and Vault B (`ExternalRef`) | both `version() == 1` | [`172f55e0…`](https://stellar.expert/explorer/testnet/tx/172f55e086b5a82d929167c95dac0ac7258bd32850b6298cc4d2bdcea03c5155), [`b62cc719…`](https://stellar.expert/explorer/testnet/tx/b62cc7195ef2c9609f8cdeb2c0a89cf9fd39555d39742375268ca0df90698dcb) |
| Agent session: 1 hour, caps, `general` and `api` budgets | policy stored | [`c82891d7…`](https://stellar.expert/explorer/testnet/tx/c82891d7e00de2d8a1516df81239b9dcdbbe0e2904e35ad680ac61ddb227f610) |
| Agent sends 25 XLM | passes, 75 XLM left | [`3c8f3017…`](https://stellar.expert/explorer/testnet/tx/3c8f30170f10430c9919b10438319350da6f52e72b6238af5bf134e22e858b44) |
| Agent tries 90 XLM | reverts `ExceedsDailyLimit` | simulation |
| Paid call, 4 XLM, category `api`, receipt recorded | receipt readable on-chain | [`3a6a8e4d…`](https://stellar.expert/explorer/testnet/tx/3a6a8e4db0a7cc99391c9cb60003a4ba278388f627dba538d175a3d78ca1efd7) |
| Same receipt again / over the `api` budget / category `payroll` | reverts `ReceiptAlreadyRecorded` / `ExceedsCategoryBudget` / `CategoryNotAllowed` | simulation |
| Register a passkey, approve a 3 XLM transfer | WebAuthn assertion verified by `secp256r1_verify`; the same assertion reused for 50 XLM reverts `InvalidWebAuthn` | [`c6f56fd5…`](https://stellar.expert/explorer/testnet/tx/c6f56fd5a7913758b023390e81c734a70ced5bd884e0c96503a1869635b61c17), [`8fa91f15…`](https://stellar.expert/explorer/testnet/tx/8fa91f151d2a76087d5cfe7c350dd8e78d2eb378fb1aff2d37bb23ec4046c7fb) |
| Add two root keys, set threshold 2 | root is 2-of-3 | [`dbe78ad1…`](https://stellar.expert/explorer/testnet/tx/dbe78ad1e1254bc54c7333ff51bd0a73ad7e2259d9a64d8a9cc601c5e3030d3f), [`90298fc0…`](https://stellar.expert/explorer/testnet/tx/90298fc048d5e5ccb998e65415b8ff43ea015d50530b4314707072267e72700d), [`2964824b…`](https://stellar.expert/explorer/testnet/tx/2964824bcf0679433e6bf66268e5acec711dd11d3f9d20bed12208a55c0dee0b) |
| Appoint 3 guardians, threshold 2 | stored | [`84a6debd…`](https://stellar.expert/explorer/testnet/tx/84a6debd0f4a33ad0419ed0f76815a42bf08a40b8c9c7a9a3288df21d27142bf) |
| Registry attestation before the lock | hybrid; `is_quantum_safe == false` | [`d2ad1c7d…`](https://stellar.expert/explorer/testnet/tx/d2ad1c7d75d1a58fc23c491bd2a155839dcb4c3e0aff8c70ff77177c7f4c78be) |
| Quantum Lock | classical signers revoked | [`bdee931b…`](https://stellar.expert/explorer/testnet/tx/bdee931b176936b6277ed95c48d2b91705ad81b927e201dc47c7137d382618fc) |
| Ed25519 transfer / one ML-DSA signature / passkey | reverts `QuantumLocked` / `ThresholdNotMet` / `QuantumLocked` | simulation |
| 10 XLM transfer signed by root keys 0 and 2 | passes | [`f05f7b3d…`](https://stellar.expert/explorer/testnet/tx/f05f7b3d10a19040c1519a314c8e0546c3a320d533bb08d5bda0ff5c2c05e74c) |
| Registry after the lock | `is_quantum_safe(A) == true`, `(B) == false` | [`48d30e28…`](https://stellar.expert/explorer/testnet/tx/48d30e28ae91f85066cf2438e14e35ad2fa8622476da6123a48191f6986ce194) |
| One guardian freezes the vault | root and agent transfers revert `Frozen`; one guardian cannot unfreeze (`ThresholdNotMet`) | [`95919a4b…`](https://stellar.expert/explorer/testnet/tx/95919a4bd6e06e4ef769a447160a9486feee97d003b2891569baf67d04e5effd) |
| Two guardians install a new root, then unfreeze | old key reverts `InvalidMldsaSignature`; new key moves funds | [`f1d99099…`](https://stellar.expert/explorer/testnet/tx/f1d99099dc4e111837c72023ffb20ca423592cf710b652f310ed17328fc15a6a), [`9aa13114…`](https://stellar.expert/explorer/testnet/tx/9aa1311456020976b3f9c0112f3be72f365c750289ac970dd4c716846e522b41), [`5b9e996f…`](https://stellar.expert/explorer/testnet/tx/5b9e996f2f337e07da6110af1fb1b11b90f46fcaa2021109868e9849b06d777e) |
| Governance: 2 admins, 20 s timelock | `upgrade_fleet` reverts `GovernanceRequired` | [`435f55d5…`](https://stellar.expert/explorer/testnet/tx/435f55d54c6d8f3106c915d789006ae920496e8f7e43bd74489181a3ebc82173) |
| Propose v2, second admin approves | canary before approval reverts `NotEnoughApprovals` | [`8079c271…`](https://stellar.expert/explorer/testnet/tx/8079c271181fc2cc473ee5b0a3ee2c9a132bb175074e3d6b29ea6e4ba2c024f5), [`d77b585e…`](https://stellar.expert/explorer/testnet/tx/d77b585e634253a421c7cfc8775c457b097027acef826de243769081b55377eb) |
| Canary upgrade of Vault A | A runs v2, B still runs v1 | [`df31df08…`](https://stellar.expert/explorer/testnet/tx/df31df08be2848cd9c087365bae168a8b59fba43644025973dd788c721698e0a) |
| Execute after the timelock | early attempt reverts `TimelockNotElapsed`; then A and B both report `version() == 2` | [`fcf864ee…`](https://stellar.expert/explorer/testnet/tx/fcf864ee2a42444358289f6a6a5fabf366fc3b962588a67746dae6bf29ad18d5) |

## What is real and what is not

| Part | Today | For production |
| :--- | :--- | :--- |
| Network | Stellar Testnet only | Mainnet deployment |
| Contracts | Unit-tested and run on Testnet; **not audited** | Independent security review |
| Root, guardian and extra keys | All generated and kept in one browser (`localStorage`) for the demo | Each key held by a different person or institution, in an HSM or hardware signer |
| Agent key | Kept in the browser | Held by the agent's own runtime |
| Factory admin | A throwaway Testnet key written by `pnpm deploy:testnet`; not in this repo, so a fresh clone cannot run step 12 | Governed mode: several admins, a timelock, a canary first |
| Paid calls | x402-style: same HTTP 402 / `X-PAYMENT` shape, settled through the vault; **no x402 facilitator** | Connect to a facilitator |
| Passkeys | Tested with locally built assertions and with one real authenticator (Chrome on a Mac). They are classical and removed by Quantum Lock. | Test on more devices and browsers |
| Browser wallets | Picker detects Varial, xBull, Rabet and Hana; **connecting is untested** | Test each extension |
| Scanner | Accounts are Ed25519; Bastione vaults are read through the registry; every other contract is "unknown" | — |
| Testnet resets | Contract IDs above disappear after a reset; `pnpm deploy:testnet` makes a new set | — |

## Where trust sits

| Who | Can | Cannot |
| :--- | :--- | :--- |
| Root (Ed25519 key, Hybrid mode only) | Move funds, change keys, add agents, lock | Anything after Quantum Lock |
| Root (ML-DSA-65 threshold) | Move funds, change keys and thresholds, add or revoke agents | Act with fewer than the threshold; reuse a signature (every accepted one bumps the vault nonce) |
| Passkey (Hybrid mode only) | Approve transfers | Anything after Quantum Lock |
| Agent | Spend inside its policy: caps, allowlist, expiry, category budgets | Exceed any limit, touch keys, spend while the vault is frozen |
| One guardian | Freeze the vault | Move funds, unfreeze |
| Guardian quorum | Unfreeze; while frozen, replace the root with a new ML-DSA-65 key | Move funds directly. Note: a quorum that replaces the root then controls the vault, so guardians must be chosen as carefully as root keys. |
| Factory admins | Change the code every vault runs | Skip approvals or the timelock in governed mode. Note: in direct mode one admin can push any code to every vault, which could move funds; that is why governed mode exists and cannot be loosened once enabled. |
| Registry | Report what each vault's code enforces | Say who holds the keys |
| Anyone | Deploy a vault, attest one, read everything | — |

## How it works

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

**Signed action digests** (shared with [`apps/web/src/lib/digest.ts`](apps/web/src/lib/digest.ts)):

```text
sha256(utf8("bastione:v1|" + action + "|" + vault + "|" + args… + "|" + nonce))

root_transfer      …|token|to|amount|nonce        passkey_transfer   …|token|to|amount|nonce
add_agent          …|agent|daily|per_tx|allowlist,csv|valid_until|name:limit,csv|nonce
revoke_agent       …|agent|nonce                  set_root_threshold …|threshold|nonce
add_root_key       …|hex(sha256(pk))|nonce        set_passkey        …|hex(sha256(pubkey))|nonce
set_guardians      …|hex(sha256(pk)),csv|threshold|nonce
freeze / unfreeze  …|nonce                        guardian_recover   …|hex(sha256(pk))|nonce
```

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

### `bastione-mldsa-verifier`

`verify(payload, key_data, sig_data) -> bool` (ML-DSA-65, OpenZeppelin `Verifier`-compatible) and `verify_with_level(level, …, context)` for ML-DSA-44/65/87. The host function traps on an invalid signature, so `verify` returns `true` or reverts; the vault calls it through `try_invoke_contract`.

### Workbench

`apps/web` is a Vite, React 19, TypeScript and Tailwind v4 app: a landing page and a twelve-step workbench. A sidebar groups the steps into Vaults, Agents, Signers, Lock and recovery, and Fleet, plus an Overview and the Exposure scanner; it collapses to an icon rail and becomes a drawer on phones. A vault inspector and a transaction feed with explorer links sit beside the steps. Buttons labelled "Try…" simulate a call that should fail and show the contract error the network returns.

## Business model

**Proposed, not yet charged.** We will check these prices with the first design partners before we charge anyone.

The contracts stay open source (MIT) and free to self-host, and **the contracts take no fee on any payment or transfer.** A treasury never pays a cut of the money it moves. We charge for the hosted service around the contracts:

| Plan | For | Proposed price | What is included |
| :--- | :--- | :--- | :--- |
| **Self-hosted** | Builders, segment 3 | Free | The five contracts, the workbench and the scripts from this repo |
| **Team** | Payment companies, small funds (segments 2 and 4) | $499 a month, up to 10 vaults | Hosted console, agent-session management, alerts on refused or frozen spends, monthly exports of every action for accounting |
| **Institution** | Fund issuers and transfer agents (segment 1) | From $2,500 a month, priced per fleet | Everything in Team, plus governed upgrades run for them (multi-admin, timelock, canary), HSM key-custody integration, quantum-exposure reports from the registry for auditors, support with a response-time commitment |
| **Migration** | Any team with existing Ed25519 accounts | One-off, per engagement | Scanner report of exposed accounts, moving assets into vaults, and the Quantum Lock ceremony |

Why a subscription rather than a fee on each payment: institutions budget for software, and a fee on every treasury movement is what they push back on hardest. Revenue grows with the number of vaults and fleets, which is what Bastione is built to manage.

## Path to production

What stands between this build and a real treasury, in order:

1. An independent audit of the five contracts.
2. Key custody: each root and guardian key in a separate HSM or hardware signer, with signing tools for ML-DSA-65.
3. Mainnet deployment under governed upgrades from day one (several admins, a timelock, a canary).
4. A real x402 facilitator and MPP support for paid calls.
5. Tests of passkeys on more devices and browsers, and of each wallet extension.

## Run it yourself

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
pnpm verify:testnet     # keyless re-check of the deployment and the README's claims
pnpm evidence:stats     # re-read the figures in "Measured" into docs/evidence/testnet.json
```

`pnpm deploy:testnet` creates a throwaway Testnet admin identity (`bastione-admin`) in your Stellar CLI and funds it from Friendbot. `pnpm demo:e2e` and `pnpm demo:x402` read `deployments.testnet.json`. After deploying your own copy, `pnpm verify:testnet` will report that this README lists different IDs, which is expected.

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
│   ├── agent-demo.ts          single agent transfer from the command line
│   └── evidence/
│       ├── verify-testnet.mjs keyless checks of every on-chain claim (CI, daily)
│       └── stats.mjs          read-only figures for "Measured"
├── docs/
│   ├── evidence/              testnet.json (measured), e2e-transactions.json
│   └── images/                README screenshots
├── .github/workflows/ci.yml   build, contract tests, live Testnet checks
├── SPEC.md                    original design specification
├── AGENTS.md                  build, test and run notes for agents
└── deployments.testnet.json   current Testnet contract IDs (no secrets)
```

## Docs

- [`SPEC.md`](SPEC.md): the original design specification.
- [`AGENTS.md`](AGENTS.md): build, test and run commands.
- [`docs/evidence/`](docs/evidence/): the measured data behind this README.

## License

[MIT](LICENSE)
