import { useState } from "react";
import type { RevertProbe, Workbench } from "../hooks/useWorkbench";
import { passkeysSupported } from "../lib/passkey";
import { Badge, Button, Field, KeyValue, StepCard, inputClass } from "./ui";
import { NeedVault, ProbeResult } from "./TreasurySteps";
import { GlyphActive, GlyphCheck, GlyphFrozen, GlyphLock, GlyphPasskey, GlyphQuorum, GlyphWarn } from "./icons";

// ---------------------------------------------------------------------------
// 06 Passkey
// ---------------------------------------------------------------------------

export function StepPasskey({ wb }: { wb: Workbench }) {
  const vault = wb.selectedVault;
  const st = wb.currentView?.status;
  const [amount, setAmount] = useState("3");
  const supported = passkeysSupported();

  return (
    <StepCard
      step={6}
      title="Passkey approval for people"
      subtitle="A device passkey (secp256r1 / WebAuthn) can approve transfers while the vault is in Hybrid mode. It is a classical key, so Quantum Lock retires it."
      done={Boolean(st?.has_passkey)}
    >
      {!vault || !st ? (
        <NeedVault />
      ) : st.quantum_locked ? (
        <p className="text-xs text-slate-400">
          This vault is quantum-locked. The passkey was revoked together with the Ed25519 root; only ML-DSA-65 keys can
          sign now.
        </p>
      ) : !supported ? (
        <p className="text-xs text-amber-300">This browser does not expose WebAuthn passkeys.</p>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap gap-2">
            <Badge tone={st.has_passkey ? "mint" : "slate"}>
              <GlyphPasskey className="h-3 w-3" /> {st.has_passkey ? "passkey registered" : "no passkey"}
            </Badge>
            {st.has_passkey && !wb.passkey && <Badge tone="amber">registered from another browser</Badge>}
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <Button variant={st.has_passkey ? "outline" : "primary"} disabled={Boolean(wb.busy)} onClick={() => wb.registerPasskey(vault)}>
              {st.has_passkey ? "Replace passkey" : "Create and register passkey"}
            </Button>
            {wb.passkey && st.has_passkey && (
              <>
                <div className="w-24">
                  <Field label="XLM">
                    <input className={inputClass} type="number" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} />
                  </Field>
                </div>
                <Button disabled={Boolean(wb.busy) || st.frozen} onClick={() => wb.passkeyTransfer(vault, wb.merchant, Number(amount))}>
                  Approve transfer with passkey
                </Button>
              </>
            )}
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
            The WebAuthn challenge is the transfer digest, so the approval is bound to this token, recipient, amount and
            nonce. The vault checks the assertion on-chain with <span className="mono">secp256r1_verify</span>.
          </p>
        </>
      )}
    </StepCard>
  );
}

// ---------------------------------------------------------------------------
// 07 Threshold root
// ---------------------------------------------------------------------------

export function StepThreshold({ wb }: { wb: Workbench }) {
  const vault = wb.selectedVault;
  const view = wb.currentView;
  const st = view?.status;

  return (
    <StepCard
      step={7}
      title="M-of-N post-quantum root"
      subtitle="Add ML-DSA-65 root keys and require several of them to sign. No single key, classical or not, can move the treasury."
      done={Boolean(st && st.root_threshold > 1)}
    >
      {!vault || !st || !view ? (
        <NeedVault />
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <span className="stamp blue flat">
              {st.root_threshold}-of-{st.root_key_count} root
            </span>
            <Badge>{wb.heldRootKeys} key(s) held in this browser</Badge>
          </div>
          <div className="mb-3 space-y-1">
            {view.rootHashes.map((h, i) => (
              <div key={h} className="flex items-center justify-between border border-white/10 px-3 py-1.5 text-xs">
                <span className="mono text-slate-500">key {i}</span>
                <span className="mono text-slate-300">{h.slice(0, 28)}…</span>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={Boolean(wb.busy) || st.root_key_count >= 5} onClick={() => wb.addRootKey(vault)}>
              Add a root key
            </Button>
            {[1, 2, 3]
              .filter((n) => n <= st.root_key_count && n !== st.root_threshold)
              .map((n) => (
                <Button key={n} disabled={Boolean(wb.busy)} onClick={() => wb.setRootThreshold(vault, n)}>
                  Require {n} of {st.root_key_count}
                </Button>
              ))}
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
            A root action carries one signature per signing key, tagged with its key index and sorted, so one key cannot be
            counted twice. After Quantum Lock, changing the key set itself needs the current threshold.
          </p>
        </>
      )}
    </StepCard>
  );
}

// ---------------------------------------------------------------------------
// 08 Guardians
// ---------------------------------------------------------------------------

export function StepGuardians({ wb }: { wb: Workbench }) {
  const vault = wb.selectedVault;
  const view = wb.currentView;
  const st = view?.status;

  return (
    <StepCard
      step={8}
      title="Appoint ML-DSA guardians"
      subtitle="Guardians are a separate post-quantum key set. They cannot spend. They can freeze the vault and, while it is frozen, replace a lost or stolen root."
      done={Boolean(st && st.guardian_count > 0)}
    >
      {!vault || !st || !view ? (
        <NeedVault />
      ) : (
        <>
          <div className="mb-3 flex flex-wrap gap-2">
            <Badge tone={st.guardian_count ? "mint" : "slate"}>
              <GlyphQuorum className="h-3 w-3" />{" "}
              {st.guardian_count ? `${st.guardian_threshold}-of-${st.guardian_count} guardians` : "no guardians"}
            </Badge>
            {st.guardian_count > 0 && <Badge>{wb.heldGuardianKeys} held in this browser</Badge>}
          </div>
          <Button disabled={Boolean(wb.busy)} variant={st.guardian_count ? "outline" : "primary"} onClick={() => wb.appointGuardians(vault, 3, 2)}>
            {st.guardian_count ? "Replace with 3 new guardians" : "Appoint 3 guardians (2 to act)"}
          </Button>
          <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
            Any one guardian can freeze. Two are needed to unfreeze or to recover. In this demo the guardian keys are
            generated here; in practice each belongs to a different person or institution.
          </p>
        </>
      )}
    </StepCard>
  );
}

// ---------------------------------------------------------------------------
// 09 Quantum Lock
// ---------------------------------------------------------------------------

export function StepQuantumLock({ wb }: { wb: Workbench }) {
  const vault = wb.selectedVault;
  const st = wb.currentView?.status;
  const [amount, setAmount] = useState("10");
  const [probe, setProbe] = useState<RevertProbe | null>(null);

  return (
    <StepCard
      step={9}
      title="Quantum Lock and ML-DSA-65 transfers"
      subtitle="One transaction retires every classical signer for good. From then on the root threshold of ML-DSA-65 keys signs each action."
      done={Boolean(st?.quantum_locked)}
    >
      {!vault || !st ? (
        <NeedVault />
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <span className={`stamp flat ${st.quantum_locked ? "ok" : "warn"}`}>
              <GlyphLock className="h-3 w-3" /> {st.quantum_locked ? "Quantum locked" : "Hybrid mode"}
            </span>
            <Badge>nonce {String(st.nonce)}</Badge>
            <Badge>
              needs {st.root_threshold} of {st.root_key_count}
            </Badge>
            {wb.heldRootKeys < st.root_threshold && <Badge tone="rose">not enough root keys in this browser</Badge>}
          </div>

          {!st.quantum_locked && (
            <div className="mb-4">
              <div className="mb-3 border border-white/10 p-3 text-[11px] leading-relaxed text-slate-400">
                <p className="mb-1.5 font-medium text-slate-200">Before you lock, check that you can still recover:</p>
                <ul className="space-y-1">
                  <li className={st.root_key_count > 0 ? "text-emerald-300" : "text-amber-300"}>
                    {st.root_key_count > 0 ? <GlyphCheck className="mr-1 inline h-3 w-3" /> : <GlyphWarn className="mr-1 inline h-3 w-3" />}ML-DSA-65 root keys: {st.root_key_count} registered, {st.root_threshold} needed to sign (step 7). After the lock these are the only keys that can move funds.
                  </li>
                  <li className={st.root_key_count > st.root_threshold ? "text-emerald-300" : "text-amber-300"}>
                    {st.root_key_count > st.root_threshold ? <GlyphCheck className="mr-1 inline h-3 w-3" /> : <GlyphWarn className="mr-1 inline h-3 w-3" />}A spare root key: with {st.root_threshold} of {st.root_key_count}, losing {st.root_key_count > st.root_threshold ? "one key still leaves enough to sign" : "any one key leaves you unable to sign"}.
                  </li>
                  <li className={st.guardian_count > 0 ? "text-emerald-300" : "text-amber-300"}>
                    {st.guardian_count > 0 ? <GlyphCheck className="mr-1 inline h-3 w-3" /> : <GlyphWarn className="mr-1 inline h-3 w-3" />}Guardians: {st.guardian_count ? `${st.guardian_threshold} of ${st.guardian_count} can freeze the vault and install a new root` : "none yet; without them a lost root key cannot be replaced"} (step 8).
                  </li>
                </ul>
                <p className="mt-1.5">In this demo the keys live in your browser. On a real treasury, each root and guardian key belongs on a separate hardware signer.</p>
              </div>
              <Button disabled={Boolean(wb.busy)} onClick={() => wb.quantumLock(vault)}>
                Quantum Lock this vault
              </Button>
              <p className="mt-2 text-[11px] text-slate-500">This cannot be undone. Ed25519 and the passkey stop working.</p>
            </div>
          )}

          <div className="flex flex-wrap items-end gap-2">
            <div className="w-24">
              <Field label="XLM">
                <input className={inputClass} type="number" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} />
              </Field>
            </div>
            <Button
              disabled={Boolean(wb.busy) || st.frozen || wb.heldRootKeys < st.root_threshold}
              onClick={() => wb.rootTransferMlDsa(vault, wb.merchant, Number(amount))}
            >
              Sign with ML-DSA-65 and send
            </Button>
            <Button
              variant="outline"
              disabled={Boolean(wb.busy)}
              onClick={async () => setProbe(await wb.simulateEd25519RootTransfer(vault, wb.merchant, Number(amount)))}
            >
              Try the Ed25519 key
            </Button>
            {st.root_threshold > 1 && (
              <Button
                variant="outline"
                disabled={Boolean(wb.busy)}
                onClick={async () => setProbe(await wb.simulateUnderThreshold(vault, wb.merchant, Number(amount)))}
              >
                Try one signature short
              </Button>
            )}
          </div>
          <ProbeResult probe={probe} />
          <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
            Signatures cover{" "}
            <span className="mono">sha256("bastione:v1|root_transfer|vault|token|to|amount|nonce")</span>. Each accepted
            action uses up the nonce, so a signature cannot be replayed.
          </p>
        </>
      )}
    </StepCard>
  );
}

// ---------------------------------------------------------------------------
// 10 Freeze and recovery
// ---------------------------------------------------------------------------

export function StepFreeze({ wb }: { wb: Workbench }) {
  const vault = wb.selectedVault;
  const st = wb.currentView?.status;
  const [probe, setProbe] = useState<RevertProbe | null>(null);

  return (
    <StepCard
      step={10}
      title="Emergency freeze and recovery"
      subtitle="If a root key is lost or stolen, a guardian stops everything. The guardians then install a new root and lift the freeze. It works after Quantum Lock."
      done={Boolean(st?.frozen)}
      accent="amber"
    >
      {!vault || !st ? (
        <NeedVault />
      ) : st.guardian_count === 0 ? (
        <p className="text-xs text-slate-500">Appoint guardians in step 8 first.</p>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <span className={`stamp flat ${st.frozen ? "bad" : "ok"}`}>
              {st.frozen ? <GlyphFrozen className="h-3 w-3" /> : <GlyphActive className="h-3 w-3" />} {st.frozen ? "Frozen" : "Active"}
            </span>
            <Badge>
              guardians {st.guardian_threshold}-of-{st.guardian_count}
            </Badge>
          </div>
          <div className="flex flex-wrap gap-2">
            {!st.frozen ? (
              <Button disabled={Boolean(wb.busy) || wb.heldGuardianKeys < 1} onClick={() => wb.freeze(vault)}>
                Freeze (1 guardian)
              </Button>
            ) : (
              <>
                <Button
                  variant="outline"
                  disabled={Boolean(wb.busy)}
                  onClick={async () => setProbe(await wb.simulateAgentTransfer(vault, wb.merchant, 1))}
                >
                  Try an agent spend
                </Button>
                <Button disabled={Boolean(wb.busy) || wb.heldGuardianKeys < st.guardian_threshold} onClick={() => wb.guardianRecover(vault)}>
                  Recover: install new root
                </Button>
                <Button disabled={Boolean(wb.busy) || wb.heldGuardianKeys < st.guardian_threshold} onClick={() => wb.unfreeze(vault)}>
                  Unfreeze ({st.guardian_threshold} guardians)
                </Button>
              </>
            )}
          </div>
          <ProbeResult probe={probe} />
          <div className="mt-3 glass-soft px-3 py-1">
            <KeyValue label="Root after recovery">one new ML-DSA-65 key, 1-of-1</KeyValue>
            <KeyValue label="While frozen">no transfer, agent spend or account authorization passes</KeyValue>
          </div>
        </>
      )}
    </StepCard>
  );
}
