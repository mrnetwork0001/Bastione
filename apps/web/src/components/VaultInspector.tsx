import type { Workbench } from "../hooks/useWorkbench";
import { formatXlm, shortAddress, shortHash, toHex } from "../lib/util";
import { Badge, Card, Copyable, KeyValue, Stat } from "./ui";

export function VaultInspector({ wb }: { wb: Workbench }) {
  const view = wb.currentView;
  const st = view?.status;

  return (
    <Card className="p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="kicker !text-slate-300">Vault inspector</h2>
        {st && (
          <span className="flex gap-1.5">
            {st.frozen && <span className="stamp flat bad">Frozen</span>}
            <span className={`stamp flat ${st.quantum_locked ? "ok" : "warn"}`}>{st.quantum_locked ? "Locked" : "Hybrid"}</span>
          </span>
        )}
      </div>

      {!view ? (
        <p className="text-xs text-slate-500">Deploy a vault to see its on-chain state here.</p>
      ) : (
        <>
          <div className="mb-3">
            <div className="mb-1 flex items-center gap-2 text-sm font-medium text-slate-100">
              {view.record.label}
              {st && <Badge>v{st.version}</Badge>}
              {st?.channel === "bastione-vault-canary" && <Badge tone="amber">canary</Badge>}
            </div>
            <Copyable value={view.record.address} display={shortAddress(view.record.address, 14, 10)} />
          </div>

          {view.error && <div className="mb-3 border border-rose-500/30 px-3 py-2 text-xs text-rose-300">{view.error}</div>}

          {st && (
            <>
              <div className="mb-3 grid grid-cols-2 gap-2">
                <Stat label="Balance" value={`${formatXlm(view.balance)} XLM`} mono tone="mint" />
                <Stat label="Nonce" value={String(st.nonce)} mono />
              </div>
              <div className="glass-soft px-3 py-1">
                <KeyValue label="Root">
                  {st.root_threshold}-of-{st.root_key_count} ML-DSA-65
                </KeyValue>
                <KeyValue label="Held here">
                  {wb.heldRootKeys} root · {wb.heldGuardianKeys} guardian
                </KeyValue>
                <KeyValue label="Guardians">
                  {st.guardian_count ? `${st.guardian_threshold}-of-${st.guardian_count}` : "none"}
                </KeyValue>
                <KeyValue label="Ed25519 root">
                  <span className={st.quantum_locked ? "text-slate-600 line-through" : ""}>{shortAddress(st.ed25519_root, 6, 4)}</span>
                </KeyValue>
                <KeyValue label="Passkey">{st.has_passkey ? "registered" : st.quantum_locked ? "revoked" : "none"}</KeyValue>
                <KeyValue label="Key 0 hash">{shortHash(toHex(st.mldsa_pk_hash), 18)}</KeyValue>
                <KeyValue label="Registry">{view.quantumSafe ? "quantum-safe" : view.attestation ? "attested, hybrid" : "not attested"}</KeyValue>
                <KeyValue label="Channel">{st.channel}</KeyValue>
              </div>
            </>
          )}
        </>
      )}
    </Card>
  );
}
