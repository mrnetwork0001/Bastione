import { useEffect, useState, type ReactNode } from "react";
import { DEPLOYMENT, NETWORK } from "./config";
import { StepRegistry, StepUpgrade } from "./components/FleetSteps";
import { StepFreeze, StepGuardians, StepPasskey, StepQuantumLock, StepThreshold } from "./components/KeySteps";
import { KeyStrip } from "./components/KeyStrip";
import { Landing } from "./components/Landing";
import { Scanner } from "./components/Scanner";
import { ALL_ITEMS, PAGES, Sidebar, useStepDone, TOTAL_STEPS, type StepKey, type ViewId } from "./components/Sidebar";
import { StepAgent, StepDeploy, StepMldsa, StepPolicy, StepReadiness } from "./components/TreasurySteps";
import { TxFeed } from "./components/TxFeed";
import { VaultInspector } from "./components/VaultInspector";
import { Button, Card, Copyable, KeyValue } from "./components/ui";
import { useWorkbench, type Workbench } from "./hooks/useWorkbench";
import { shortAddress } from "./lib/util";
import { GlyphMenu } from "./components/icons";

/** The address bar holds `#app` or `#app/<view>`; anything else is the landing page. */
function parseHash(): { launched: boolean; view: ViewId } {
  const hash = window.location.hash;
  if (!hash.startsWith("#app")) return { launched: false, view: "overview" };
  const id = hash.slice(5) as ViewId;
  return { launched: true, view: ALL_ITEMS.some((i) => i.id === id) ? id : "overview" };
}

export default function App() {
  const [route, setRoute] = useState(parseHash);

  useEffect(() => {
    const onHash = () => setRoute(parseHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const go = (hash: string) => {
    window.location.hash = hash;
    window.scrollTo({ top: 0 });
  };

  return route.launched ? (
    <WorkbenchApp view={route.view} onSelect={(id) => go(id === "overview" ? "#app" : `#app/${id}`)} onHome={() => go("")} />
  ) : (
    <Landing onLaunch={() => go("#app")} />
  );
}

function SetupRequired() {
  return (
    <Card className="max-w-2xl p-8">
      <div className="kicker mb-2">Setup</div>
      <h2 className="display-m text-slate-50">Deploy the contracts to Testnet first</h2>
      <p className="mb-4 mt-2 text-sm leading-relaxed text-slate-400">
        No contract IDs were found in <span className="mono">apps/web/.env.local</span>. The deploy script builds the
        WASMs, deploys the verifier, policy, factory and registry, uploads vault v1 and v2, and writes the IDs for this
        workbench.
      </p>
      <pre className="mono overflow-x-auto border border-white/10 bg-slate-950 p-4 text-xs leading-relaxed text-emerald-300">
{`cargo test
pnpm deploy:testnet
pnpm dev`}
      </pre>
    </Card>
  );
}

const STEP_VIEWS: Record<StepKey, (wb: Workbench) => ReactNode> = {
  readiness: (wb) => <StepReadiness wb={wb} />,
  key: (wb) => <StepMldsa wb={wb} />,
  vaults: (wb) => <StepDeploy wb={wb} />,
  policy: (wb) => <StepPolicy wb={wb} />,
  agent: (wb) => <StepAgent wb={wb} />,
  passkey: (wb) => <StepPasskey wb={wb} />,
  threshold: (wb) => <StepThreshold wb={wb} />,
  guardians: (wb) => <StepGuardians wb={wb} />,
  lock: (wb) => <StepQuantumLock wb={wb} />,
  freeze: (wb) => <StepFreeze wb={wb} />,
  registry: (wb) => <StepRegistry wb={wb} />,
  upgrade: (wb) => <StepUpgrade wb={wb} />,
};

function Overview({ wb, onSelect }: { wb: Workbench; onSelect: (id: ViewId) => void }) {
  const done = useStepDone(wb);
  const completed = PAGES.flatMap((p) => p.steps).filter((x) => done[x.key]).length;
  // "Freeze" is an emergency action, so it never counts as the next thing to do.
  const next = PAGES.find((p) => p.steps.some((x) => !done[x.key] && x.key !== "freeze"));

  return (
    <div className="space-y-5">
      <KeyStrip wb={wb} />

      <Card className="p-5 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="kicker mb-1">Progress</div>
            <div className="display-m text-slate-50">
              {completed} <span className="text-slate-500">of {TOTAL_STEPS} steps done</span>
            </div>
          </div>
          {next && <Button onClick={() => onSelect(next.id)}>Continue: {next.label}</Button>}
        </div>
        <div className="mt-4 flex h-1.5 w-full overflow-hidden bg-white/[0.06]">
          <div className="bg-emerald-400 transition-all" style={{ width: `${(completed / TOTAL_STEPS) * 100}%` }} />
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {PAGES.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onSelect(p.id)}
              className="border border-white/10 px-3.5 py-3 text-left transition-colors hover:border-emerald-400/50"
            >
              <div className="mb-2 flex items-center gap-2 text-[13.5px] font-medium text-slate-100">
                <p.icon className="h-4 w-4 text-emerald-400" /> {p.label}
              </div>
              <ul className="space-y-1">
                {p.steps.map((x) => (
                  <li key={x.key} className="flex items-center gap-2 text-[12px]">
                    <span className={`mono text-[10px] ${done[x.key] ? "text-emerald-400" : "text-slate-600"}`}>
                      {String(x.n).padStart(2, "0")}
                    </span>
                    <span className={done[x.key] ? "text-slate-500 line-through decoration-slate-700" : "text-slate-300"}>
                      {x.label}
                    </span>
                  </li>
                ))}
              </ul>
            </button>
          ))}
        </div>
      </Card>

      <Card className="p-5 sm:p-6">
        <div className="kicker mb-2">Contracts on {NETWORK.name}</div>
        <div className="glass-soft px-3 py-1">
          {(
            [
              ["Factory", DEPLOYMENT.factoryId],
              ["Registry", DEPLOYMENT.registryId],
              ["Policy", DEPLOYMENT.policyId],
              ["ML-DSA verifier", DEPLOYMENT.verifierId],
            ] as const
          ).map(([label, id]) => (
            <KeyValue key={label} label={label}>
              <Copyable value={id} display={shortAddress(id, 12, 10)} />
            </KeyValue>
          ))}
        </div>
      </Card>
    </div>
  );
}

function WorkbenchApp({ view, onSelect, onHome }: { view: ViewId; onSelect: (id: ViewId) => void; onHome: () => void }) {
  const wb = useWorkbench();
  const [drawer, setDrawer] = useState(false);
  const item = ALL_ITEMS.find((i) => i.id === view) ?? ALL_ITEMS[0];
  const order = ALL_ITEMS.map((i) => i.id);
  const at = order.indexOf(view);
  const prev = at > 0 ? ALL_ITEMS[at - 1] : null;
  const next = at < order.length - 1 ? ALL_ITEMS[at + 1] : null;

  return (
    <div className="app-shell">
      <Sidebar wb={wb} view={view} onSelect={onSelect} onHome={onHome} open={drawer} onClose={() => setDrawer(false)} />

      <div className="app-col">
        <header className="app-topbar">
          <button type="button" onClick={() => setDrawer(true)} className="flex items-center gap-2 text-slate-200" aria-label="Open menu">
            <GlyphMenu className="h-5 w-5" />
            <span className="text-[15px] font-semibold tracking-tight">Bastione</span>
          </button>
          <span className="mono truncate text-[11px] text-slate-400">{item.label}</span>
        </header>

        <main className="app-page">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
            <div>
              <div className="kicker mb-1.5">
                Workbench
                {item.steps.length > 0 && (
                  <>
                    {" "}
                    <b>·</b> steps {String(item.steps[0].n).padStart(2, "0")}–
                    {String(item.steps[item.steps.length - 1].n).padStart(2, "0")} of {TOTAL_STEPS}
                  </>
                )}
              </div>
              <h1 className="display-m text-slate-50">{item.label}</h1>
              <p className="mt-1 max-w-xl text-[13px] leading-relaxed text-slate-400">{item.blurb}</p>
            </div>
            {wb.busy && (
              <span className="mono flex items-center gap-2 text-[11px] text-slate-400">
                <span className="live-dot" /> {wb.busy}
              </span>
            )}
          </div>

          {!wb.configured ? (
            <SetupRequired />
          ) : view === "overview" ? (
            <Overview wb={wb} onSelect={onSelect} />
          ) : view === "scanner" ? (
            <Scanner wb={wb} />
          ) : (
            <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
              <div className="space-y-5">
                {item.steps.map((x) => (
                  <div key={x.key}>{STEP_VIEWS[x.key](wb)}</div>
                ))}
                <div className="flex items-center justify-between gap-3">
                  {prev ? (
                    <Button variant="outline" size="sm" onClick={() => onSelect(prev.id)}>
                      Back: {prev.label}
                    </Button>
                  ) : (
                    <span />
                  )}
                  {next && (
                    <Button size="sm" onClick={() => onSelect(next.id)}>
                      Next: {next.label}
                    </Button>
                  )}
                </div>
              </div>
              <aside className="space-y-5 xl:sticky xl:top-6 xl:self-start">
                <VaultInspector wb={wb} />
                <TxFeed entries={wb.txLog} />
              </aside>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
