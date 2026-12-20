import { ArrowLeft, ExternalLink, RotateCcw, ShieldCheck } from "lucide-react";
import { DEPLOYMENT, NETWORK } from "../config";
import { shortAddress } from "../lib/util";
import { Badge, Button, Copyable } from "./ui";

export function Header({ onReset, onHome }: { onReset: () => void; onHome: () => void }) {
  return (
    <header className="mb-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-400/10 ring-1 ring-emerald-400/30">
            <ShieldCheck className="h-6 w-6 text-emerald-300" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight text-slate-50">
                Bastione
              </h1>
              <Badge tone="mint">Workbench</Badge>
              <Badge>Stellar Protocol 30</Badge>
            </div>
            <p className="mt-1 max-w-2xl text-sm leading-relaxed text-slate-400">
              Institutional smart treasury with hybrid Ed25519 + ML-DSA-65 root control, policy-bound
              delegated agent operations, and Protocol 28 atomic fleet upgrades.
            </p>
          </div>
        </div>

        <div className="flex flex-col items-end gap-2">
          <div className="flex items-center gap-2">
            <Badge tone="sky">{NETWORK.name}</Badge>
            <a
              href={NETWORK.explorerUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-emerald-300"
            >
              Explorer <ExternalLink className="h-3 w-3" />
            </a>
            <Button variant="ghost" size="sm" onClick={onHome} title="Back to landing page">
              <ArrowLeft className="h-3.5 w-3.5" /> Home
            </Button>
            <Button variant="ghost" size="sm" onClick={onReset} title="Clear demo keys and state">
              <RotateCcw className="h-3.5 w-3.5" /> Reset
            </Button>
          </div>
          <div className="flex flex-wrap justify-end gap-1.5">
            {DEPLOYMENT.factoryId && (
              <Copyable
                value={DEPLOYMENT.factoryId}
                display={`factory ${shortAddress(DEPLOYMENT.factoryId, 6, 5)}`}
              />
            )}
            {DEPLOYMENT.registryId && (
              <Copyable
                value={DEPLOYMENT.registryId}
                display={`registry ${shortAddress(DEPLOYMENT.registryId, 6, 5)}`}
              />
            )}
            {DEPLOYMENT.verifierId && (
              <Copyable
                value={DEPLOYMENT.verifierId}
                display={`verifier ${shortAddress(DEPLOYMENT.verifierId, 6, 5)}`}
              />
            )}
            {DEPLOYMENT.policyId && (
              <Copyable
                value={DEPLOYMENT.policyId}
                display={`policy ${shortAddress(DEPLOYMENT.policyId, 6, 5)}`}
              />
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
