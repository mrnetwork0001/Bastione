import { useState } from "react";
import { Ban, Bot, Layers, Play, Plus, Receipt, RefreshCw, Search, ShieldAlert, UserPlus } from "lucide-react";
import { DEFAULT_VAULT_FUNDING_XLM, NETWORK } from "../config";
import type { RevertProbe, Workbench } from "../hooks/useWorkbench";
import { ML_DSA_65_SIGNATURE_LEN } from "../lib/mldsa";
import type { AccountInfo } from "../lib/stellar";
import { formatXlm, shortAddress } from "../lib/util";
import { Badge, Button, Copyable, Field, KeyValue, StepCard, inputClass } from "./ui";

/** Outcome line for a simulated call that was expected to revert. */
export function ProbeResult({ probe }: { probe: RevertProbe | null }) {
  if (!probe) return null;
  return (
    <div
      className={`mt-3 border px-3 py-2.5 text-xs ${
        probe.reverted ? "border-rose-500/30 text-rose-300" : "border-emerald-400/30 text-emerald-300"
      }`}
    >
      <span className="mono font-semibold">
        {probe.reverted ? `REVERTS · ${probe.name}` : "WOULD SUCCEED"}
      </span>
      <span className="ml-2 text-slate-400">{probe.hint}</span>
    </div>
  );
}

export function NeedVault() {
  return <p className="text-xs text-slate-500">Deploy or select a vault in step 3 first.</p>;
}

// ---------------------------------------------------------------------------
// 01 Readiness
// ---------------------------------------------------------------------------

export function StepReadiness({ wb }: { wb: Workbench }) {
  const [address, setAddress] = useState(wb.operator.publicKey());
  const [result, setResult] = useState<AccountInfo | null>(null);
  const [checking, setChecking] = useState(false);
  const xlm = result?.balances?.find((b) => b.asset_type === "native")?.balance;

  return (
    <StepCard
      step={1}
      title="Quantum readiness check"
      subtitle="Look up any Stellar account. Every G… address is controlled by a classical Ed25519 key."
      done={Boolean(result)}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex-1">
          <Field label="Stellar account (G…)">
            <input className={`${inputClass} mono text-xs`} value={address} onChange={(e) => setAddress(e.target.value)} />
          </Field>
        </div>
        <Button
          disabled={checking || !address.trim()}
          onClick={async () => {
            setChecking(true);
            try {
              setResult(await wb.checkReadiness(address.trim()));
            } finally {
              setChecking(false);
            }
          }}
        >
          <Search className="h-4 w-4" /> {checking ? "Checking…" : "Check exposure"}
        </Button>
      </div>

      {result && (
        <div className="mt-4 flex items-start gap-3 border border-rose-500/30 px-4 py-3">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <div>
            <span className="stamp bad flat">Quantum exposed</span>
            <p className="mt-2 text-xs leading-relaxed text-slate-400">
              {result.exists
                ? `This account exists${xlm ? ` and holds ${Number(xlm).toLocaleString()} XLM` : ""}. Its master key is Ed25519, which a large enough quantum computer could forge.`
                : result.error
                  ? `Horizon could not be reached (${result.error}).`
                  : "This account is not funded on Testnet yet. It is still an Ed25519 address."}{" "}
              A Bastione vault adds an ML-DSA-65 root and can retire the Ed25519 key for good.
            </p>
          </div>
        </div>
      )}
    </StepCard>
  );
}

// ---------------------------------------------------------------------------
// 02 ML-DSA key
// ---------------------------------------------------------------------------

export function StepMldsa({ wb }: { wb: Workbench }) {
  return (
    <StepCard
      step={2}
      title="Generate an ML-DSA-65 keypair"
      subtitle="A FIPS 204 post-quantum key, generated in this browser. Its public half goes into every vault you deploy."
      done
    >
      <div className="mb-3 flex flex-wrap gap-2">
        <Badge tone="mint">NIST level 3</Badge>
        <Badge>ML-DSA-65</Badge>
        <Badge>FIPS 204</Badge>
      </div>
      <div className="glass-soft px-3 py-1">
        <KeyValue label="Fingerprint">
          <Copyable value={wb.fingerprints[0]} display={`${wb.fingerprints[0].slice(0, 32)}…`} />
        </KeyValue>
        <KeyValue label="Sizes">
          public key {wb.keyring[0].publicKey.length} B · signature {ML_DSA_65_SIGNATURE_LEN} B
        </KeyValue>
        <KeyValue label="Keyring">{wb.keyring.length} ML-DSA-65 key(s) in this browser</KeyValue>
      </div>
      <div className="mt-3 flex items-center justify-between gap-3">
        <p className="text-[11px] leading-relaxed text-slate-500">
          Demo keys live in localStorage. A real deployment keeps them in an HSM or hardware signer.
        </p>
        <Button variant="secondary" size="sm" onClick={wb.regenerateMldsa}>
          <RefreshCw className="h-3.5 w-3.5" /> New key
        </Button>
      </div>
    </StepCard>
  );
}

// ---------------------------------------------------------------------------
// 03 Deploy
// ---------------------------------------------------------------------------

export function StepDeploy({ wb }: { wb: Workbench }) {
  const nextLabel = `Vault ${String.fromCharCode(65 + wb.vaults.length)}`;
  const unfunded = wb.balances.operator === 0n;

  return (
    <StepCard
      step={3}
      title="Deploy vaults from the factory"
      subtitle="Each vault points at the factory's shared executable, so the whole fleet can be upgraded together."
      done={wb.vaults.length > 0}
    >
      {unfunded && (
        <div className="mb-3 flex items-center justify-between gap-3 border border-amber-400/30 px-3 py-2.5">
          <span className="text-xs text-amber-300">The root account needs Testnet XLM before it can deploy.</span>
          <Button size="sm" onClick={() => wb.fund("operator")} disabled={Boolean(wb.busy)}>
            Fund with Friendbot
          </Button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => wb.deployVault(nextLabel)} disabled={Boolean(wb.busy) || unfunded}>
          <Plus className="h-4 w-4" /> Deploy {nextLabel}
        </Button>
        <span className="text-[11px] text-slate-500">
          Deploys the vault, then funds it with {DEFAULT_VAULT_FUNDING_XLM} XLM.
        </span>
      </div>

      {wb.vaults.length > 0 && (
        <div className="mt-4 space-y-2">
          {wb.vaults.map((v) => {
            const view = wb.vaultViews[v.address];
            const st = view?.status;
            const active = wb.selectedVault === v.address;
            return (
              <button
                key={v.address}
                type="button"
                onClick={() => wb.selectVault(v.address)}
                className={`flex w-full items-center justify-between gap-3 border px-3 py-2.5 text-left transition-colors ${
                  active ? "border-emerald-400/60" : "border-white/10 hover:border-white/25"
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <Layers className={`h-4 w-4 shrink-0 ${active ? "text-emerald-400" : "text-slate-500"}`} />
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-100">{v.label}</div>
                    <div className="mono truncate text-[11px] text-slate-500">{shortAddress(v.address, 10, 8)}</div>
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                  <Badge>v{st?.version ?? "…"}</Badge>
                  {st && <Badge>{st.root_threshold}-of-{st.root_key_count}</Badge>}
                  {st?.quantum_locked && <Badge tone="mint">locked</Badge>}
                  {st?.frozen && <Badge tone="rose">frozen</Badge>}
                  <span className="mono text-[11px] text-slate-400">{formatXlm(view?.balance ?? 0n)} XLM</span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </StepCard>
  );
}

// ---------------------------------------------------------------------------
// 04 Agent policy
// ---------------------------------------------------------------------------

function parseCategories(text: string): Array<{ name: string; limitXlm: number }> {
  return text
    .split(/[,\n]+/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const [name, limit] = part.split(":").map((s) => s.trim());
      return { name, limitXlm: Number(limit) };
    })
    .filter((c) => c.name && c.limitXlm > 0);
}

export function StepPolicy({ wb }: { wb: Workbench }) {
  const vault = wb.selectedVault;
  const policy = wb.currentView?.policy ?? null;
  const [daily, setDaily] = useState(String(wb.defaults.daily));
  const [perTx, setPerTx] = useState(String(wb.defaults.perTx));
  const [allowlist, setAllowlist] = useState(wb.merchant);
  const [minutes, setMinutes] = useState("60");
  const [categories, setCategories] = useState("general:200, api:10");

  const expiry = policy && policy.valid_until > 0n ? new Date(Number(policy.valid_until) * 1000) : null;
  const expired = expiry ? expiry.getTime() <= Date.now() : false;

  return (
    <StepCard
      step={4}
      title="Give an agent a time-boxed, budgeted session"
      subtitle="The agent signs with its own key. Its caps, allowlist, expiry and category budgets are enforced by the policy contract."
      done={Boolean(policy?.active)}
      accent="amber"
    >
      {!vault ? (
        <NeedVault />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Daily cap (XLM / 24h)">
              <input className={inputClass} type="number" min={1} value={daily} onChange={(e) => setDaily(e.target.value)} />
            </Field>
            <Field label="Per-transaction cap (XLM)">
              <input className={inputClass} type="number" min={1} value={perTx} onChange={(e) => setPerTx(e.target.value)} />
            </Field>
            <Field label="Session length (minutes)" hint="0 = never expires">
              <input className={inputClass} type="number" min={0} value={minutes} onChange={(e) => setMinutes(e.target.value)} />
            </Field>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label="Recipient allowlist" hint="Comma-separated addresses. Empty = any recipient.">
              <input className={`${inputClass} mono text-xs`} value={allowlist} onChange={(e) => setAllowlist(e.target.value)} />
            </Field>
            <Field label="Category budgets (name:XLM)" hint="Empty = any category. Plain transfers use “general”.">
              <input className={`${inputClass} mono text-xs`} value={categories} onChange={(e) => setCategories(e.target.value)} />
            </Field>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              disabled={Boolean(wb.busy)}
              onClick={() =>
                wb.addAgent(vault, {
                  dailyXlm: Number(daily),
                  perTxXlm: Number(perTx),
                  allowlist: allowlist.split(/[\s,]+/).filter(Boolean),
                  sessionMinutes: Number(minutes),
                  categories: parseCategories(categories),
                })
              }
            >
              <UserPlus className="h-4 w-4" /> {policy ? "Replace the agent policy" : "Add agent and set policy"}
            </Button>
            {policy?.active && (
              <Button variant="outline" onClick={() => wb.revokeAgent(vault)} disabled={Boolean(wb.busy)}>
                <Ban className="h-4 w-4" /> Revoke agent
              </Button>
            )}
          </div>

          {policy && (
            <div className="mt-4 border border-white/10 px-4 py-3">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <Badge tone={policy.active && !expired ? "mint" : "rose"}>
                  {!policy.active ? "revoked" : expired ? "session expired" : "active"}
                </Badge>
                <span className="mono text-[11px] text-slate-500">
                  {expiry ? `session ends ${expiry.toLocaleTimeString()}` : "no expiry"}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-x-6 sm:grid-cols-4">
                <KeyValue label="Daily">{formatXlm(policy.daily_limit)}</KeyValue>
                <KeyValue label="Per-tx">{formatXlm(policy.per_tx_limit)}</KeyValue>
                <KeyValue label="Spent">{formatXlm(policy.spent_in_window)}</KeyValue>
                <KeyValue label="Left">
                  <span className="text-emerald-400">{formatXlm(policy.daily_limit - policy.spent_in_window)}</span>
                </KeyValue>
              </div>
              {policy.categories.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {policy.categories.map((c) => (
                    <Badge key={c.name}>
                      {c.name} {formatXlm(c.spent)}/{formatXlm(c.limit)}
                    </Badge>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </StepCard>
  );
}

// ---------------------------------------------------------------------------
// 05 Agent spend and paid calls
// ---------------------------------------------------------------------------

export function StepAgent({ wb }: { wb: Workbench }) {
  const vault = wb.selectedVault;
  const policy = wb.currentView?.policy ?? null;
  const [amount, setAmount] = useState("25");
  const [payAmount, setPayAmount] = useState("4");
  const [category, setCategory] = useState("api");
  const [resource, setResource] = useState("https://api.example/v1/report");
  const [probe, setProbe] = useState<RevertProbe | null>(null);
  const agentFunded = wb.balances.agent > 0n;
  const ready = Boolean(vault && policy?.active && agentFunded && !wb.busy);
  const lastReceipt = wb.receipts[0];

  if (!vault || !policy) {
    return (
      <StepCard step={5} title="Agent spend and paid API calls" subtitle="Needs an agent policy from step 4." accent="amber">
        <p className="text-xs text-slate-500">Add an agent in step 4 first.</p>
      </StepCard>
    );
  }

  return (
    <StepCard
      step={5}
      title="Agent spend and paid API calls"
      subtitle="Spends inside the policy go through. Anything outside it reverts on-chain. A paid call records its receipt in the same transaction."
      done={policy.spent_in_window > 0n}
      accent="amber"
    >
      <div className="mb-3 flex flex-wrap gap-2">
        <Badge>
          <Bot className="h-3 w-3" /> {shortAddress(wb.agent.publicKey(), 6, 4)}
        </Badge>
        <Badge>left today {formatXlm(policy.daily_limit - policy.spent_in_window)} XLM</Badge>
      </div>

      {!agentFunded && (
        <div className="mb-3 flex items-center justify-between gap-3 border border-amber-400/30 px-3 py-2.5">
          <span className="text-xs text-amber-300">The agent pays its own network fees and needs a little XLM.</span>
          <Button size="sm" onClick={() => wb.fund("agent")} disabled={Boolean(wb.busy)}>
            Fund agent
          </Button>
        </div>
      )}

      <div className="kicker mb-2">Transfer</div>
      <div className="flex flex-wrap items-end gap-2">
        <div className="w-28">
          <Field label="XLM">
            <input className={inputClass} type="number" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} />
          </Field>
        </div>
        <Button disabled={!ready} onClick={() => wb.agentTransfer(vault, wb.merchant, Number(amount))}>
          <Play className="h-4 w-4" /> Send
        </Button>
        <Button
          variant="outline"
          disabled={Boolean(wb.busy)}
          onClick={async () => setProbe(await wb.simulateAgentTransfer(vault, wb.merchant, 90))}
        >
          Try 90 XLM
        </Button>
      </div>

      <div className="kicker mb-2 mt-5">Paid API call (x402-style)</div>
      <div className="grid gap-2 sm:grid-cols-[1fr_6rem_7rem]">
        <Field label="Resource">
          <input className={`${inputClass} mono text-xs`} value={resource} onChange={(e) => setResource(e.target.value)} />
        </Field>
        <Field label="XLM">
          <input className={inputClass} type="number" min={1} value={payAmount} onChange={(e) => setPayAmount(e.target.value)} />
        </Field>
        <Field label="Category">
          <input className={`${inputClass} mono text-xs`} value={category} onChange={(e) => setCategory(e.target.value)} />
        </Field>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button disabled={!ready} onClick={() => wb.agentPayment(vault, resource, Number(payAmount), category)}>
          <Receipt className="h-4 w-4" /> Pay and record receipt
        </Button>
        <Button
          variant="outline"
          disabled={Boolean(wb.busy) || !lastReceipt}
          onClick={async () =>
            lastReceipt && setProbe(await wb.simulateAgentPayment(vault, Number(payAmount), lastReceipt.category, lastReceipt.hash))
          }
        >
          Replay last receipt
        </Button>
        <Button
          variant="outline"
          disabled={Boolean(wb.busy)}
          onClick={async () => setProbe(await wb.simulateAgentPayment(vault, 1, "payroll"))}
        >
          Try category “payroll”
        </Button>
      </div>

      <ProbeResult probe={probe} />

      {wb.receipts.length > 0 && (
        <div className="mt-4 space-y-1.5">
          {wb.receipts.slice(0, 3).map((r) => (
            <a
              key={r.hash}
              href={`${NETWORK.explorerUrl}/tx/${r.txHash}`}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-between gap-3 border border-white/10 px-3 py-2 text-xs hover:border-emerald-400/40"
            >
              <span className="mono truncate text-slate-300">receipt {r.hash.slice(0, 20)}…</span>
              <span className="mono shrink-0 text-slate-500">
                {formatXlm(r.amount)} XLM · {r.category}
              </span>
            </a>
          ))}
        </div>
      )}

      <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
        The receipt hash commits to the payment request (resource, payee, asset, amount, nonce). A seller checks it by
        reading the vault. <span className="mono">pnpm demo:x402</span> runs the full HTTP 402 round trip against a local
        server.
      </p>
    </StepCard>
  );
}
