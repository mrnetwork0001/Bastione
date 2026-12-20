import { useEffect, useState } from "react";
import { ArrowUpCircle, BadgeCheck, CheckCircle2, FlaskConical, Timer, Users, XCircle } from "lucide-react";
import { DEMO_TIMELOCK_SECS, DEPLOYMENT } from "../config";
import type { RevertProbe, Workbench } from "../hooks/useWorkbench";
import { fromHex, shortAddress, shortHash, toHex } from "../lib/util";
import { Badge, Button, KeyValue, StepCard } from "./ui";
import { NeedVault, ProbeResult } from "./TreasurySteps";

// ---------------------------------------------------------------------------
// 11 Registry
// ---------------------------------------------------------------------------

export function StepRegistry({ wb }: { wb: Workbench }) {
  const vault = wb.selectedVault;
  const view = wb.currentView;
  const att = view?.attestation;
  const stale = Boolean(att && view?.status && att.quantum_locked !== view.status.quantum_locked);

  return (
    <StepCard
      step={11}
      title="Quantum readiness registry"
      subtitle="A public contract any Stellar app can query before it deals with a treasury: is this vault post-quantum only, and with which keys?"
      done={Boolean(att)}
    >
      {!vault || !view?.status ? (
        <NeedVault />
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <span className={`stamp flat ${view.quantumSafe ? "ok" : "warn"}`}>
              is_quantum_safe → {String(view.quantumSafe)}
            </span>
            <Badge>live read</Badge>
            {stale && <Badge tone="amber">snapshot is out of date</Badge>}
          </div>
          <Button disabled={Boolean(wb.busy)} onClick={() => wb.attest(vault)}>
            <BadgeCheck className="h-4 w-4" /> {att ? "Refresh attestation" : "Publish attestation"}
          </Button>
          {att && (
            <div className="mt-4 glass-soft px-3 py-1">
              <KeyValue label="Control mode">{att.quantum_locked ? "quantum-locked" : "hybrid"}</KeyValue>
              <KeyValue label="Root">
                {att.root_threshold}-of-{att.root_key_count} ML-DSA-65 · {att.guardian_count} guardian(s)
              </KeyValue>
              <KeyValue label="Root key 0 hash">{shortHash(toHex(att.mldsa_pk_hash), 24)}</KeyValue>
              <KeyValue label="WASM hash">{shortHash(toHex(att.wasm_hash), 24)}</KeyValue>
              <KeyValue label="Attested">
                ledger {att.ledger} · {new Date(Number(att.attested_at) * 1000).toLocaleTimeString()}
              </KeyValue>
            </div>
          )}
          <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
            Anyone can publish an attestation, but only for vaults the factory deployed, and the registry reads the vault
            itself. <span className="mono">is_quantum_safe</span> reads the vault at call time, so it cannot go stale. It
            reports what the vault's code enforces; it does not vouch for who holds the keys.
          </p>
        </>
      )}
    </StepCard>
  );
}

// ---------------------------------------------------------------------------
// 12 Fleet upgrade
// ---------------------------------------------------------------------------

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(id);
  }, [active]);
  return now;
}

export function StepUpgrade({ wb }: { wb: Workbench }) {
  const [probe, setProbe] = useState<RevertProbe | null>(null);
  const gov = wb.governance;
  const proposal = wb.proposal;
  const governed = Boolean(gov && (gov.threshold > 1 || gov.timelock_secs > 0n));
  const now = useNow(Boolean(proposal));
  const wait = proposal ? Math.max(0, Number(proposal.eta) - now) : 0;
  const approved = Boolean(proposal && gov && proposal.approvals.length >= gov.threshold);
  const allV2 = wb.vaults.length > 0 && wb.vaults.every((v) => wb.vaultViews[v.address]?.status?.version === 2);
  const v2 = fromHex(DEPLOYMENT.vaultWasmV2Hash);
  const admin = wb.admin;
  const busy = Boolean(wb.busy);

  return (
    <StepCard
      step={12}
      title="Fleet upgrade: all at once, or staged"
      subtitle="One entry in the factory decides every vault's code. Upgrade the fleet in a single transaction, or govern it: two admins, a timelock, and a canary vault first."
      done={allV2}
    >
      <div className="glass-soft mb-4 px-3 py-1">
        <KeyValue label="Factory">{shortAddress(DEPLOYMENT.factoryId, 8, 6)}</KeyValue>
        <KeyValue label="v1 → v2">
          {shortHash(DEPLOYMENT.vaultWasmV1Hash, 12)} → {shortHash(DEPLOYMENT.vaultWasmV2Hash, 12)}
        </KeyValue>
        <KeyValue label="Governance">
          {gov ? `${gov.threshold}-of-${gov.admins.length} admins · timelock ${String(gov.timelock_secs)}s` : "…"}
        </KeyValue>
      </div>

      {!admin ? (
        <p className="text-xs text-amber-300">
          No admin key is configured. Run <span className="mono">pnpm deploy:testnet</span> to write one into
          apps/web/.env.local.
        </p>
      ) : !governed ? (
        <>
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy || allV2} onClick={wb.upgradeFleet}>
              <ArrowUpCircle className="h-4 w-4" /> Upgrade the whole fleet now
            </Button>
            <Button variant="outline" disabled={busy} onClick={wb.configureGovernance}>
              <Users className="h-4 w-4" /> Switch to governed upgrades
            </Button>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
            Governed mode adds a second admin (a key in this browser) and a {DEMO_TIMELOCK_SECS}s timelock. It cannot be
            switched back by one admin, so pick one path per deployment.
          </p>
        </>
      ) : (
        <>
          {wb.balances.admin2 === 0n && (
            <div className="mb-3 flex items-center justify-between gap-3 border border-amber-400/30 px-3 py-2.5">
              <span className="text-xs text-amber-300">Admin 2 needs Testnet XLM to send its approval.</span>
              <Button size="sm" disabled={busy} onClick={() => wb.fund("admin2")}>
                Fund admin 2
              </Button>
            </div>
          )}

          <ol className="space-y-2">
            <GovRow n={1} done={Boolean(proposal)} label="Admin 1 proposes v2 (published on the canary channel only)">
              <Button size="sm" disabled={busy || Boolean(proposal) || allV2} onClick={wb.proposeUpgrade}>
                Propose
              </Button>
            </GovRow>
            <GovRow n={2} done={approved} label={`Admin 2 approves (${proposal?.approvals.length ?? 0} of ${gov?.threshold ?? 2})`}>
              <Button size="sm" disabled={busy || !proposal || approved || wb.balances.admin2 === 0n} onClick={wb.approveUpgrade}>
                Approve
              </Button>
            </GovRow>
            <GovRow
              n={3}
              done={Boolean(proposal?.canaries.length)}
              label={
                proposal?.canaries.length
                  ? `Canary: ${shortAddress(proposal.canaries[0], 6, 4)} runs v2 alone`
                  : "Roll v2 to the selected vault first"
              }
            >
              <Button
                size="sm"
                disabled={busy || !approved || !wb.selectedVault || Boolean(proposal?.canaries.includes(wb.selectedVault))}
                onClick={() => wb.canaryUpgrade(wb.selectedVault)}
              >
                <FlaskConical className="h-3.5 w-3.5" /> Canary
              </Button>
            </GovRow>
            <GovRow n={4} done={allV2} label={proposal && wait > 0 ? `Timelock: ${wait}s left` : "Execute for the whole fleet"}>
              <Button size="sm" disabled={busy || !approved || wait > 0} onClick={wb.executeUpgrade}>
                {wait > 0 ? <Timer className="h-3.5 w-3.5" /> : <ArrowUpCircle className="h-3.5 w-3.5" />} Execute
              </Button>
            </GovRow>
          </ol>

          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={async () =>
                setProbe(await wb.simulateFleet("Simulate the one-transaction upgrade under governance", "upgrade_fleet", { new_vault_wasm_hash: v2 }))
              }
            >
              Try the one-transaction path
            </Button>
            {proposal && wait > 0 && (
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={async () =>
                  setProbe(await wb.simulateFleet("Simulate executing before the timelock", "execute_upgrade", { caller: admin.publicKey() }))
                }
              >
                Try executing early
              </Button>
            )}
            {proposal && (
              <Button variant="outline" size="sm" disabled={busy} onClick={wb.cancelUpgrade}>
                <XCircle className="h-3.5 w-3.5" /> Cancel proposal
              </Button>
            )}
          </div>
          <ProbeResult probe={probe} />
        </>
      )}

      {wb.vaults.length > 0 && (
        <div className="mt-4 space-y-1.5">
          {wb.vaults.map((v) => {
            const st = wb.vaultViews[v.address]?.status;
            return (
              <div key={v.address} className="flex items-center justify-between border border-white/10 px-3 py-2 text-xs">
                <span className="flex items-center gap-2 text-slate-200">
                  <CheckCircle2 className={`h-3.5 w-3.5 ${st?.version === 2 ? "text-emerald-400" : "text-slate-600"}`} />
                  {v.label}
                  <span className="mono text-slate-500">{shortAddress(v.address, 8, 6)}</span>
                </span>
                <span className="flex items-center gap-1.5">
                  {st?.channel === "bastione-vault-canary" && <Badge tone="amber">canary</Badge>}
                  <Badge tone={st?.version === 2 ? "mint" : "slate"}>version() == {st?.version ?? "…"}</Badge>
                </span>
              </div>
            );
          })}
        </div>
      )}
    </StepCard>
  );
}

function GovRow({ n, done, label, children }: { n: number; done: boolean; label: string; children: React.ReactNode }) {
  return (
    <li className="flex items-center justify-between gap-3 border border-white/10 px-3 py-2">
      <span className="flex min-w-0 items-center gap-2.5 text-xs text-slate-300">
        <span
          className={`mono flex h-5 w-5 shrink-0 items-center justify-center text-[10px] font-semibold ${
            done ? "bg-emerald-400 text-emerald-950" : "border border-white/15 text-slate-500"
          }`}
        >
          {n}
        </span>
        <span className="truncate">{label}</span>
      </span>
      <span className="shrink-0">{children}</span>
    </li>
  );
}
