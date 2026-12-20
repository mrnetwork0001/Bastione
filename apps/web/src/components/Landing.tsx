import type { CSSProperties } from "react";
import { Reveal, Words } from "../hooks/useReveal";
import { Badge, Figure } from "./ui";
import { HeroLattice } from "./HeroLattice";
import { GlyphAgent, GlyphBudget, GlyphChip, GlyphContract, GlyphDown, GlyphKey, GlyphLock, GlyphPasskey, GlyphReceipt, GlyphShield, GlyphThreat, GlyphVault, GlyphWallet } from "./icons";

const STATS = [
  { label: "ML-DSA-65 public key", value: "1,952 B" },
  { label: "ML-DSA-65 signature", value: "3,309 B" },
  { label: "NIST security level", value: "Level 3" },
  { label: "Signature scheme", value: "FIPS 204" },
];

const THREATS = [
  {
    icon: GlyphThreat,
    title: "Quantum exposure",
    body: "Every Stellar G-address today is controlled by a classical Ed25519 key. A cryptographically relevant quantum computer running Shor's algorithm could derive that private key — and every RWA or stablecoin balance behind it becomes forgeable.",
  },
  {
    icon: GlyphAgent,
    title: "Operational key risk",
    body: "Treasuries want AI agents and operators to settle invoices and x402/MPP bills, but handing them the root key turns every automation into a single point of compromise.",
  },
  {
    icon: GlyphVault,
    title: "Fleet maintenance",
    body: "An organization with many treasury accounts cannot coordinate separate contract upgrades. Patching one by one is slow, error-prone, and leaves windows of inconsistent code.",
  },
];

const PILLARS = [
  {
    icon: GlyphShield,
    title: "Post-Quantum Root Control",
    body: "Bastione vaults are hybrid smart accounts controlled by both an Ed25519 root account and a FIPS 204 ML-DSA-65 verifying key. Root actions work with either signature. A one-click Quantum Lock permanently revokes the classical Ed25519 path, after which every root and admin action requires a native on-chain ML-DSA-65 verification through Protocol 30's ml_dsa_65_verify host function.",
    bullets: [
      "Hybrid Ed25519 + ML-DSA-65 mode on deploy",
      "Quantum Lock revokes Ed25519 permanently and emits an event",
      "ML-DSA-65 signatures verified natively on Soroban (CAP-0087)",
      "OpenZeppelin Verifier-compatible verify() ABI",
    ],
    tags: ["CAP-0087", "ML-DSA-65", "FIPS 204"],
    tone: "mint" as const,
    num: "01",
  },
  {
    icon: GlyphAgent,
    title: "Delegated Agent Operations",
    body: "Scoped operator and AI-agent signers are bound to an on-chain Spending Policy contract keyed by (vault, agent). Agents sign with their own Stellar key and never touch the ML-DSA root. Every spend is checked against the policy before a single stroop moves — and the root can revoke an agent instantly.",
    bullets: [
      "Rolling 24h daily cap (86,400s window, auto-resets)",
      "Per-transaction cap",
      "Recipient allowlist (up to 64 addresses, empty = unrestricted)",
      "Instant kill switch: revoke_agent",
      "Vault enforces policy, then calls token.transfer(vault → recipient)",
    ],
    tags: ["Daily caps", "Per-tx caps", "Allowlist"],
    tone: "amber" as const,
    num: "02",
  },
  {
    icon: GlyphVault,
    title: "Atomic Fleet Upgrades",
    body: "Every org vault is deployed by a Protocol 28 shared-executable factory using ContractExecutable::ExternalRef. All vaults resolve their code through one executable reference entry owned by the factory. A single admin transaction updates that entry, and every vault in the fleet immediately runs the new code — no per-vault migration, no mixed versions.",
    bullets: [
      "deploy_vault() via Env::executable_refs() + ExternalRef",
      "upgrade_fleet(new_wasm_hash) patches all vaults in one tx",
      "version() returns 1 on v1 WASM and 2 on v2 WASM",
      "Permissionless vault creation; admin-only upgrades",
    ],
    tags: ["CAP-0085", "ExternalRef", "v1 → v2"],
    tone: "indigo" as const,
    num: "03",
  },
];

const CONTRACTS = [
  {
    icon: GlyphPasskey,
    name: "bastione-mldsa-verifier",
    role: "FIPS 204 external verifier",
    body: "Wraps Protocol 30 host functions for ML-DSA-44/65/87. Exposes the OpenZeppelin Verifier ABI: verify(payload, key_data, sig_data) -> bool, plus verify_with_level(...). Invalid signatures trap, which the vault catches through try_invoke_contract and maps to a typed error.",
    entrypoints: "verify · verify_with_level · verify_65 · params · algorithm",
  },
  {
    icon: GlyphBudget,
    name: "bastione-policy",
    role: "On-chain spending policy",
    body: "Stores PolicyState per (vault, agent): daily_limit, per_tx_limit, window_start, spent_in_window, allowlist, active. Every mutation is authorized by the vault. enforce_spend reverts with specific errors: ExceedsPerTxLimit, ExceedsDailyLimit, RecipientNotAllowed, AgentRevoked.",
    entrypoints: "set_policy · enforce_spend · revoke_agent · get_policy · remaining · is_allowed",
  },
  {
    icon: GlyphWallet,
    name: "bastione-vault",
    role: "Hybrid post-quantum smart account",
    body: "Holds the treasury assets and implements CustomAccountInterface (__check_auth) so it is a full Stellar smart account: Ed25519 or ML-DSA-65 signatures authorize any dApp call. Also exposes root/admin/agent treasury entrypoints and canonical signed-action digests with nonce replay protection.",
    entrypoints:
      "quantum_lock · add_agent · revoke_agent · execute_root_transfer · execute_agent_transfer · get_status · *_digest · __check_auth",
  },
  {
    icon: GlyphVault,
    name: "bastione-factory",
    role: "Protocol 28 fleet factory",
    body: "Owns the shared executable reference entry (tag \"bastione-vault\") pointing at the active vault WASM hash. deploy_vault deploys ExternalRef vaults with deterministic salt addresses; upgrade_fleet atomically updates the shared entry for every vault.",
    entrypoints:
      "deploy_vault · upgrade_fleet · list_vaults · current_wasm_hash · predict_vault_address · get_config",
  },
  {
    icon: GlyphReceipt,
    name: "bastione-registry",
    role: "Quantum readiness registry",
    body: "A public record any Stellar app can query. attest(vault) accepts only vaults the factory deployed and stores what the vault itself reports: control mode, root threshold, guardians, key hash and WASM hash. is_quantum_safe(address) reads the vault live, so it cannot go stale.",
    entrypoints: "attest · get_attestation · is_quantum_safe · is_bastione_vault · list_attested",
  },
];

const EXTRAS = [
  {
    icon: GlyphKey,
    title: "M-of-N post-quantum root",
    body: "Up to five ML-DSA-65 root keys with a signing threshold. A 2-of-3 vault needs two distinct keys on every root action, with no classical fallback after Quantum Lock.",
  },
  {
    icon: GlyphShield,
    title: "Readiness registry",
    body: "An on-chain answer to “is this treasury quantum-safe?”. It is read from the vault's own code, so any app can check it before it interacts.",
  },
  {
    icon: GlyphAgent,
    title: "Time-boxed agent sessions",
    body: "An agent key carries an expiry and per-category budgets, for example “API calls only, 10 XLM a day, for one hour”. When the time is up it stops working without a revoke.",
  },
  {
    icon: GlyphContract,
    title: "Paid calls with on-chain receipts",
    body: "The agent answers an HTTP 402 payment request through the vault. The payment and its receipt hash land in one transaction, and the seller verifies it from the chain.",
  },
  {
    icon: GlyphVault,
    title: "Staged fleet upgrades",
    body: "Governed mode needs several admins and a timelock. The new code goes to one canary vault first, then to the fleet once the timelock has passed.",
  },
  {
    icon: GlyphPasskey,
    title: "Passkey approvals",
    body: "People can approve transfers with a device passkey (WebAuthn, secp256r1) while the vault is in Hybrid mode. Quantum Lock retires it with the other classical keys.",
  },
  {
    icon: GlyphBudget,
    title: "Network exposure scanner",
    body: "Paste any list of Stellar addresses and see which are Ed25519-exposed, which have migrated to a hybrid vault, and which are quantum-locked.",
  },
  {
    icon: GlyphLock,
    title: "Guardian freeze and recovery",
    body: "A separate set of ML-DSA guardian keys can freeze a vault at once and, while it is frozen, replace a lost or stolen root. It works after Quantum Lock.",
  },
];

const DEMO_STEPS = [
  { n: "1", title: "Quantum readiness check", body: "Look up any Stellar G… address. It is flagged as classical Ed25519 only: quantum exposed." },
  { n: "2", title: "Generate an ML-DSA-65 keypair", body: "FIPS 204 keygen in the browser with @noble/post-quantum." },
  { n: "3", title: "Deploy vaults from the factory", body: "Vault A and Vault B are deployed as Protocol 28 ExternalRef vaults. Both report version() == 1." },
  { n: "4", title: "Give an agent a session", body: "Daily and per-transaction caps, a recipient allowlist, an expiry time and per-category budgets." },
  { n: "5", title: "Agent spend and a paid API call", body: "25 XLM passes. 90 XLM reverts with ExceedsDailyLimit. A paid call records its receipt on-chain; replaying it reverts." },
  { n: "6", title: "Approve with a passkey", body: "A WebAuthn assertion over the transfer digest is verified on-chain with secp256r1_verify." },
  { n: "7", title: "Raise the root to M-of-N", body: "Add ML-DSA-65 root keys and require two of three to sign." },
  { n: "8", title: "Appoint guardians", body: "Three ML-DSA guardian keys; any one can freeze, two can unfreeze or recover." },
  { n: "9", title: "Quantum Lock", body: "Ed25519 and the passkey are revoked. One signature short reverts with ThresholdNotMet; the full threshold moves funds." },
  { n: "10", title: "Freeze and recover", body: "A guardian freezes the vault, the guardians install a new root key, then lift the freeze." },
  { n: "11", title: "Publish an attestation", body: "The registry records the vault's control mode. is_quantum_safe turns true after the lock." },
  { n: "12", title: "Upgrade the fleet", body: "All at once in one transaction, or governed: two admins, a timelock, and a canary vault that runs v2 first." },
];

const GUARANTEES = [
  {
    icon: GlyphLock,
    title: "Nonce replay protection",
    body: "Every accepted ML-DSA-65 root signature consumes the vault nonce. The signed digest binds vault address, action, every argument, and the current nonce — a replayed signature fails with InvalidMldsaSignature.",
  },
  {
    icon: GlyphKey,
    title: "One key, one vault",
    body: "The ML-DSA public key hash is stored in the vault at construction and shown in get_status(). The vault rejects signatures from any other key.",
  },
  {
    icon: GlyphContract,
    title: "Typed on-chain errors",
    body: "Policy violations revert with explicit contract error codes (ExceedsPerTxLimit, ExceedsDailyLimit, RecipientNotAllowed, AgentRevoked, QuantumLocked, InvalidMldsaSignature) instead of silent failures.",
  },
  {
    icon: GlyphReceipt,
    title: "Event trail",
    body: "QuantumLocked, AgentAdded, AgentRevoked, RootTransfer, AgentTransfer, PolicySet, SpendEnforced, VaultDeployed and FleetUpgraded events give auditors a complete on-chain history.",
  },
];

const STACK = [
  ["Smart contracts", "Rust · soroban-sdk 30.1.0 · wasm32v1-none"],
  ["Post-quantum", "ML-DSA-65 (NIST FIPS 204, Level 3) via Protocol 30 host crypto"],
  ["Fleet upgrades", "Protocol 28 shared executables (Env::executable_refs + ExternalRef)"],
  ["Smart account", "CustomAccountInterface::__check_auth (Ed25519 / ML-DSA-65 threshold / passkey)"],
  ["Passkeys", "WebAuthn assertions verified on-chain with secp256r1_verify"],
  ["Verifier ABI", "OpenZeppelin stellar-accounts Verifier-compatible"],
  ["Frontend", "Vite · React 19 · TypeScript · Tailwind CSS v4"],
  ["Crypto in browser", "@noble/post-quantum 0.8.0 · @noble/hashes"],
  ["Chain SDK", "@stellar/stellar-sdk 17.5.0 · Soroban RPC"],
];

const FAQ = [
  {
    q: "Is Bastione custodial?",
    a: "No. The vault is a Stellar contract account whose root keys belong to the organization. The frontend workbench generates demo keys in your browser and never sends secret keys anywhere; on-chain enforcement lives entirely in the Soroban contracts.",
  },
  {
    q: "What happens to my Ed25519 key after Quantum Lock?",
    a: "It is permanently revoked for vault root and admin actions. The vault rejects the classical path with QuantumLocked and requires a valid ML-DSA-65 signature over the canonical action digest. The lock cannot be undone.",
  },
  {
    q: "Can an agent drain the treasury?",
    a: "Only within its policy: never more than the per-tx cap, never more than the remaining rolling 24h daily cap, and only to allowlisted recipients (when an allowlist is set). The root can revoke the agent at any time with one transaction.",
  },
  {
    q: "How does the fleet upgrade work?",
    a: "Vaults are deployed with ContractExecutable::ExternalRef pointing at an executable reference entry owned by the factory. upgrade_fleet(new_wasm_hash) updates that one entry, so every vault resolves to the new WASM on its next invocation — atomically in a single transaction.",
  },
];

function Crest() {
  return <span className="crest-logo" aria-hidden="true" />;
}

export function Landing({ onLaunch }: { onLaunch: () => void }) {
  return (
    <div className="relative min-h-screen overflow-x-clip">
      {/* Fixed topbar (Quorate) */}
      <header className="fixed inset-x-0 top-0 z-40 border-b border-white/[0.07] bg-[#0a0b0d]/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[calc(75vw+288px)] items-center justify-between px-4 sm:px-6 lg:px-8">
          <a href="#top" className="flex items-center gap-2.5 text-slate-50">
            <Crest />
            <span className="text-[21px] font-semibold tracking-[-0.026em]">Bastione</span>
          </a>
          <nav className="hidden items-center gap-7 text-sm text-slate-300 md:flex">
            <a href="#problem" className="u-link">
              Problem
            </a>
            <a href="#features" className="u-link">
              Solution
            </a>
            <a href="#how-it-works" className="u-link">
              Architecture
            </a>
            <a href="#demo" className="u-link">
              Demo
            </a>
            <a href="#faq" className="u-link">
              FAQ
            </a>
          </nav>
        </div>
      </header>

      <div id="top" className="mx-auto max-w-[calc(50vw+576px)] px-4 pb-20 sm:px-6 lg:px-8">
        {/* ---------------- Hero (Quorate dawn-sky campaign) ---------------- */}
        <section className="campaign relative flex min-h-[92svh] items-center justify-center pb-16 pt-28 text-center">
          <div className="sky" aria-hidden="true" />
          <div className="pointer-events-none absolute inset-0 grid-paper" aria-hidden="true" />
          <HeroLattice />
          <div className="glow glow-blue left-[8%] top-[18%] h-64 w-64" aria-hidden="true" />
          <div className="glow glow-warm right-[6%] top-[30%] h-56 w-56" aria-hidden="true" />

          <div className="relative z-10 mx-auto max-w-4xl">
            <div className="fade-in mb-6 inline-flex items-center gap-2.5 border border-white/15 px-3 py-1.5 font-mono text-[10.5px] uppercase tracking-[0.16em] text-slate-300">
              <span className="live-dot" />
              Stellar Hacks · Full Orbit 2026
              <span className="text-slate-500">/</span>
              Protocol 30
            </div>

            <h1 className="display-xl hero-title text-slate-50">
              <span className="hero-line">
                <Words text="The post-quantum smart treasury" />
              </span>
              <br />
              <Words text="for" offset={4} />
              <br />
              <span className="accent">
                <Words text="institutional Stellar assets" offset={5} />
              </span>
            </h1>

            <p className="reveal-sub mx-auto mt-6 max-w-2xl text-[16px] leading-[1.65] text-slate-300 sm:text-[17.5px]">
              Bastione is a non-custodial smart treasury for organizations holding RWA and
              stablecoins on Stellar. It combines a hybrid Ed25519 + ML-DSA-65 root, policy-bound
              delegated agent operations, and atomic fleet-wide upgrades, all enforced on-chain by five
              Soroban contracts.
            </p>

            <div className="fade-in mt-9 flex flex-wrap items-center justify-center gap-3" style={{ "--at": "350ms" } as CSSProperties}>
              <button type="button" onClick={onLaunch} className="pill !min-h-[52px] !px-7 !text-[16px]">
                Launch App
              </button>
              <a href="#how-it-works" className="pill-ghost !min-h-[52px] !px-7 !text-[16px]">
                How it works
              </a>
            </div>

            <p className="fade-in mt-5 font-mono text-[11px] tracking-[0.04em] text-slate-400" style={{ "--at": "500ms" } as CSSProperties}>
              No wallet extension required — demo keys are generated in your browser.
            </p>
            <p className="hero-hint fade-in mt-2 font-mono text-[10.5px] uppercase tracking-[0.14em] text-slate-500" style={{ "--at": "650ms" } as CSSProperties}>
              Move the cursor to bend the lattice · click to send a pulse
            </p>
          </div>

          <div className="absolute bottom-6 left-1/2 hidden -translate-x-1/2 flex-col items-center gap-2 text-slate-500 sm:flex">
            <GlyphDown className="h-4 w-4 animate-bounce" />
          </div>
        </section>

        {/* ---------------- Stats strip (corner-tick figure) ---------------- */}
        <Reveal>
          <section className="relative -mt-4 mb-24">
            <Figure caption="Protocol 30 parameters" meta="FIPS 204 · ML-DSA-65" className="q-drift-none">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {STATS.map((s) => (
                  <div key={s.label} className="rounded-lg border border-white/[0.07] bg-white/[0.02] px-4 py-4 text-center">
                    <div className="mono text-xl font-semibold tracking-tight text-emerald-200">
                      {s.value}
                    </div>
                    <div className="mt-1 font-mono text-[10px] uppercase tracking-[0.14em] text-slate-500">
                      {s.label}
                    </div>
                  </div>
                ))}
              </div>
            </Figure>
          </section>
        </Reveal>

        {/* ---------------- 01 · Problem ---------------- */}
        <section id="problem" className="mb-28 scroll-mt-24">
          <Reveal>
            <div className="mb-8 max-w-2xl">
              <div className="kicker-line kicker mb-4">
                <b>01</b> · The problem
              </div>
              <h2 className="display-l text-slate-50">
                <Words text="Three risks institutions on Stellar cannot ignore" />
              </h2>
              <p className="reveal-sub mt-4 text-[15px] leading-relaxed text-slate-400">
                Stellar's RWA and stablecoin ecosystem is secured today by classical Ed25519 keys and
                managed with single-root accounts. Bastione addresses the quantum, operational, and
                maintenance risks in one architecture.
              </p>
            </div>
          </Reveal>
          <div className="grid gap-4 md:grid-cols-3">
            {THREATS.map((t, i) => (
              <Reveal key={t.title} delay={i * 90}>
                <div className="panel panel-lift h-full p-6">
                  <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-rose-500/10 text-rose-300 ring-1 ring-rose-400/25">
                    <t.icon className="h-6 w-6" />
                  </div>
                  <div className="kicker mb-2">RISK 0{i + 1}</div>
                  <h3 className="text-[17px] font-semibold tracking-tight text-slate-100">
                    {t.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-400">{t.body}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </section>

        {/* ---------------- 02 · Solution pillars ---------------- */}
        <section id="features" className="mb-28 scroll-mt-24">
          <Reveal>
            <div className="mb-10 max-w-2xl">
              <div className="kicker-line kicker mb-4">
                <b>02</b> · The solution
              </div>
              <h2 className="display-l text-slate-50">
                <Words text="Three layers of treasury defense" />
              </h2>
              <p className="reveal-sub mt-4 text-[15px] leading-relaxed text-slate-400">
                Each pillar is enforced on-chain by Soroban contracts — no off-chain trust required.
              </p>
            </div>
          </Reveal>
          <div className="grid gap-4 lg:grid-cols-3">
            {PILLARS.map((p, i) => (
              <Reveal key={p.title} delay={i * 110}>
                <div className="panel card-stamp panel-lift flex h-full flex-col p-6">
                  <div className="mb-5 flex items-center justify-between">
                    <div
                      className={`flex h-11 w-11 items-center justify-center rounded-xl ${
                        p.tone === "mint"
                          ? "bg-emerald-500/15 text-emerald-200 ring-1 ring-emerald-400/30"
                          : p.tone === "amber"
                            ? "bg-amber-400/10 text-amber-300 ring-1 ring-amber-400/25"
                            : "bg-indigo-500/15 text-indigo-200 ring-1 ring-indigo-400/30"
                      }`}
                    >
                      <p.icon className="h-6 w-6" />
                    </div>
                    <span className="mono text-[11px] tracking-[0.14em] text-slate-500">
                      {p.num}
                    </span>
                  </div>
                  <h3 className="text-[19px] font-semibold tracking-tight text-slate-50">
                    {p.title}
                  </h3>
                  <p className="mt-2.5 text-[13.5px] leading-relaxed text-slate-400">{p.body}</p>
                  <ul className="mt-4 flex-1 space-y-2">
                    {p.bullets.map((b) => (
                      <li key={b} className="flex items-start gap-2 text-[12.5px] leading-snug text-slate-300">
                        <span className="mt-[7px] h-[5px] w-[5px] shrink-0 bg-emerald-300/90" aria-hidden="true" />
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-5 flex flex-wrap gap-1.5">
                    {p.tags.map((t) => (
                      <Badge key={t} tone={p.tone}>
                        {t}
                      </Badge>
                    ))}
                  </div>
                </div>
              </Reveal>
            ))}
          </div>
        </section>

        {/* ---------------- Beyond the pillars ---------------- */}
        <section id="more" className="mb-28 scroll-mt-24">
          <Reveal>
            <div className="mb-10 max-w-2xl">
              <div className="kicker-line kicker mb-4">
                <b>02b</b> · What else is built in
              </div>
              <h2 className="display-l text-slate-50">
                <Words text="Eight things a real treasury" /> <span className="accent">needs next</span>
              </h2>
              <p className="reveal-sub mt-4 text-[15px] leading-relaxed text-slate-400">
                Each one is implemented in the contracts, covered by tests and exercised on Testnet.
              </p>
            </div>
          </Reveal>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {EXTRAS.map((x, i) => (
              <Reveal key={x.title} delay={(i % 4) * 70}>
                <div className="panel panel-lift h-full p-5">
                  <div className="mb-3 flex items-center justify-between">
                    <x.icon className="h-6 w-6 text-emerald-400" />
                    <span className="mono text-[10px] tracking-[0.14em] text-slate-600">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                  </div>
                  <h3 className="text-[14.5px] font-semibold tracking-tight text-slate-100">{x.title}</h3>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-slate-400">{x.body}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </section>

        {/* ---------------- 03 · Architecture ---------------- */}
        <section id="how-it-works" className="mb-28 scroll-mt-24">
          <Reveal>
            <div className="mb-10 max-w-2xl">
              <div className="kicker-line kicker mb-4">
                <b>03</b> · Architecture
              </div>
              <h2 className="display-l text-slate-50">
                <Words text="Five Soroban contracts working together" />
              </h2>
              <p className="reveal-sub mt-4 text-[15px] leading-relaxed text-slate-400">
                Vaults hold the assets and delegate verification and policy checks. The factory owns
                the shared executable that determines every vault's code.
              </p>
            </div>
          </Reveal>

          <Reveal delay={80}>
            <div className="mb-6">
              <Figure caption="Contract topology" meta="CAP-0087 · CAP-0085 · CustomAccountInterface">
                <div className="grid items-stretch gap-3 md:grid-cols-[1.2fr_auto_1fr]">
                  <div className="space-y-3">
                    <div className="rounded-xl rounded-xl border border-indigo-400/30 bg-indigo-500/[0.08] px-4 py-3.5">
                      <div className="mono text-xs font-semibold text-indigo-200">bastione-factory</div>
                      <div className="mono mt-1 text-[11px] text-slate-400">
                        executable_refs["bastione-vault"] → WASM hash
                      </div>
                    </div>
                    <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/[0.08] px-4 py-3.5">
                      <div className="mono text-xs font-semibold text-emerald-200">
                        Org Vault A · Org Vault B (C…)
                      </div>
                      <div className="mono mt-1 text-[11px] text-slate-400">
                        ExternalRef → shared vault WASM
                      </div>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3.5">
                      <div className="mono text-xs font-semibold text-slate-200">
                        Stellar Asset Contract (XLM / USDC / RWA)
                      </div>
                      <div className="mono mt-1 text-[11px] text-slate-400">
                        transfer(vault → recipient)
                      </div>
                    </div>
                  </div>
                  <div className="hidden items-center justify-center md:flex">
                    <div className="relative h-full w-px bg-white/10">
                      <span className="scanline absolute left-0 top-0 h-16 w-px bg-emerald-300/80" />
                    </div>
                  </div>
                  <div className="space-y-3">
                    <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/[0.08] px-4 py-3.5">
                      <div className="mono text-xs font-semibold text-emerald-200">
                        bastione-mldsa-verifier
                      </div>
                      <div className="mono mt-1 text-[11px] text-slate-400">
                        ml_dsa_65_verify(pk, msg, sig, ctx)
                      </div>
                    </div>
                    <div className="rounded-xl border border-amber-400/30 bg-amber-400/[0.06] px-4 py-3.5">
                      <div className="mono text-xs font-semibold text-amber-300">bastione-policy</div>
                      <div className="mono mt-1 text-[11px] text-slate-400">
                        enforce_spend(vault, agent, to, amount)
                      </div>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3.5">
                      <div className="mono text-xs font-semibold text-slate-200">Signers</div>
                      <div className="mono mt-1 text-[11px] text-slate-400">
                        Ed25519 root · ML-DSA-65 root · delegated agent
                      </div>
                    </div>
                  </div>
                </div>
              </Figure>
            </div>
          </Reveal>

          <div className="grid gap-4 md:grid-cols-2">
            {CONTRACTS.map((c, i) => (
              <Reveal key={c.name} delay={i * 80}>
                <div className="panel panel-lift h-full p-5">
                  <div className="mb-3 flex items-center gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/[0.05] text-emerald-200 ring-1 ring-white/10">
                      <c.icon className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="mono text-[13px] font-semibold text-slate-100">{c.name}</div>
                      <div className="kicker !text-[9.5px]">{c.role}</div>
                    </div>
                  </div>
                  <p className="text-[13.5px] leading-relaxed text-slate-400">{c.body}</p>
                  <div className="mono mt-4 rounded-lg border border-white/[0.08] bg-slate-950/60 px-3 py-2.5 text-[10.5px] leading-relaxed text-emerald-200/80">
                    {c.entrypoints}
                  </div>
                </div>
              </Reveal>
            ))}
          </div>
        </section>

        {/* ---------------- 04 · Security model ---------------- */}
        <section className="mb-28">
          <Reveal>
            <div className="mb-10 max-w-2xl">
              <div className="kicker-line kicker mb-4">
                <b>04</b> · Security model
              </div>
              <h2 className="display-l text-slate-50">
                <Words text="What the contracts guarantee" />
              </h2>
            </div>
          </Reveal>
          <div className="grid gap-4 sm:grid-cols-2">
            {GUARANTEES.map((g, i) => (
              <Reveal key={g.title} delay={i * 80}>
                <div className="glass-soft flex h-full gap-3.5 rounded-2xl p-5">
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-200 ring-1 ring-emerald-400/25">
                    <g.icon className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-100">{g.title}</h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{g.body}</p>
                  </div>
                </div>
              </Reveal>
            ))}
          </div>
        </section>

        {/* ---------------- 05 · Guided demo ---------------- */}
        <section id="demo" className="mb-28 scroll-mt-24">
          <Reveal>
            <div className="panel relative overflow-hidden rounded-3xl p-8 sm:p-10">
              <div className="glow glow-blue -right-16 -top-16 h-56 w-56" aria-hidden="true" />
              <div className="relative">
                <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
                  <div className="max-w-xl">
                    <div className="kicker-line kicker mb-4">
                      <b>05</b> · Live guided demo
                    </div>
                    <h2 className="display-m text-slate-50">
                      <Words text="From exposed key to quantum-safe treasury in minutes" />
                    </h2>
                    <p className="reveal-sub mt-3 text-sm leading-relaxed text-slate-400">
                      The workbench walks through twelve steps and an exposure scanner. Every action is a
                      real Testnet transaction, or a simulation where the point is that the network
                      refuses it.
                    </p>
                  </div>
                  <span className="stamp blue flat">
                    <GlyphChip className="h-3 w-3" /> Soroban native verification
                  </span>
                </div>
                <div className="grid gap-x-10 gap-y-6 md:grid-cols-2">
                  {DEMO_STEPS.map((s) => (
                    <div key={s.n} className="flex gap-3.5">
                      <div className="mono mt-0.5 flex h-7 w-7 shrink-0 shrink-0 items-center justify-center rounded-md bg-emerald-500/15 text-[11px] font-semibold text-emerald-200 ring-1 ring-emerald-400/30">
                        {String(s.n).padStart(2, "0")}
                      </div>
                      <div>
                        <h3 className="text-[14px] font-semibold text-slate-100">{s.title}</h3>
                        <p className="mt-0.5 text-[12.5px] leading-relaxed text-slate-400">{s.body}</p>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="mono mt-9 flex flex-wrap items-center gap-2.5 border-t border-white/[0.08] pt-6 text-[11px] text-slate-500">
                  <GlyphLock className="h-3.5 w-3.5 text-emerald-300/80" />
                  <span>ml_dsa_65_verify</span>
                  <span>·</span>
                  <GlyphPasskey className="h-3.5 w-3.5 text-indigo-300/80" />
                  <span>Env::executable_refs()</span>
                  <span>·</span>
                  <span>CustomAccountInterface::__check_auth</span>
                </div>
              </div>
            </div>
          </Reveal>
        </section>

        {/* ---------------- 06 · Stack ---------------- */}
        <section className="mb-28">
          <Reveal>
            <div className="mb-8 max-w-2xl">
              <div className="kicker-line kicker mb-4">
                <b>06</b> · Under the hood
              </div>
              <h2 className="display-l text-slate-50">
                <Words text="2026 Stellar stack" />
              </h2>
            </div>
          </Reveal>
          <Reveal delay={80}>
            <div className="panel overflow-hidden">
              <table className="w-full text-left text-sm">
                <tbody>
                  {STACK.map(([k, v], i) => (
                    <tr
                      key={k}
                      className={`border-b border-white/[0.06] last:border-0 ${
                        i % 2 === 0 ? "bg-white/[0.015]" : ""
                      }`}
                    >
                      <td className="w-44 px-5 py-3.5 font-mono text-[10px] uppercase tracking-[0.14em] text-slate-500 sm:w-56">
                        {k}
                      </td>
                      <td className="px-5 py-3.5 text-[13.5px] text-slate-200">{v}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Reveal>
        </section>

        {/* ---------------- 07 · FAQ ---------------- */}
        <section id="faq" className="mb-28 scroll-mt-24">
          <Reveal>
            <div className="mb-8 max-w-2xl">
              <div className="kicker-line kicker mb-4">
                <b>07</b> · FAQ
              </div>
              <h2 className="display-l text-slate-50">
                <Words text="Common questions" />
              </h2>
            </div>
          </Reveal>
          <div className="grid gap-4 md:grid-cols-2">
            {FAQ.map((f, i) => (
              <Reveal key={f.q} delay={i * 70}>
                <div className="panel panel-lift h-full p-5">
                  <h3 className="text-[14.5px] font-semibold text-slate-100">{f.q}</h3>
                  <p className="mt-2 text-[12.5px] leading-relaxed text-slate-400">{f.a}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </section>

        {/* ---------------- Final CTA ---------------- */}
        <Reveal>
          <section className="relative overflow-hidden rounded-3xl border border-white/[0.08] px-6 py-16 text-center">
            <div className="sky !rounded-3xl" aria-hidden="true" />
            <div className="pointer-events-none absolute inset-0 grid-paper rounded-3xl" aria-hidden="true" />
            <div className="relative z-10">
              <span className="stamp blue lg stamp-press mb-6 inline-flex">
                <GlyphShield className="h-4 w-4" /> Quantum Ready
              </span>
              <h2 className="display-l text-slate-50">
                <Words text="Try the live workbench" />
              </h2>
              <p className="reveal-sub mx-auto mt-4 max-w-lg max-w-lg text-[15px] leading-relaxed text-slate-300">
                Deploy a vault, run a delegated agent against its spending policy, flip Quantum Lock,
                and upgrade the whole fleet atomically.
              </p>
              <button type="button" onClick={onLaunch} className="pill mt-8 !min-h-[52px] !px-8 !text-[16px]">
                Launch App
              </button>
            </div>
          </section>
        </Reveal>

        <footer className="mt-16 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] pt-6 text-[11.5px] text-slate-500">
          <span className="flex items-center gap-2">
            <Crest /> Bastione · Post-Quantum Institutional Smart Treasury on Stellar
          </span>
          <span className="mono">MIT · Stellar Hacks: Full Orbit 2026</span>
        </footer>
      </div>
    </div>
  );
}
