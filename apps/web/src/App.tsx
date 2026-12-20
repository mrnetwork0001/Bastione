import { useEffect, useState } from "react";
import { Header } from "./components/Header";
import { Landing } from "./components/Landing";
import { KeyStrip } from "./components/KeyStrip";
import { StepRegistry, StepUpgrade } from "./components/FleetSteps";
import { StepFreeze, StepGuardians, StepPasskey, StepQuantumLock, StepThreshold } from "./components/KeySteps";
import { Scanner } from "./components/Scanner";
import { StepAgent, StepDeploy, StepMldsa, StepPolicy, StepReadiness } from "./components/TreasurySteps";
import { TxFeed } from "./components/TxFeed";
import { VaultInspector } from "./components/VaultInspector";
import { Card } from "./components/ui";
import { useWorkbench } from "./hooks/useWorkbench";

const TABS = [
  { id: "treasury", label: "Treasury", steps: "01–05" },
  { id: "keys", label: "Keys & recovery", steps: "06–10" },
  { id: "fleet", label: "Registry & fleet", steps: "11–12" },
  { id: "scanner", label: "Exposure scanner", steps: "" },
] as const;
type TabId = (typeof TABS)[number]["id"];

function SetupRequired() {
  return (
    <Card className="mx-auto max-w-2xl p-8">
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

export default function App() {
  const [launched, setLaunched] = useState<boolean>(() => window.location.hash === "#app");

  useEffect(() => {
    const onHash = () => setLaunched(window.location.hash === "#app");
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const go = (app: boolean) => {
    setLaunched(app);
    window.location.hash = app ? "#app" : "";
    window.scrollTo({ top: 0 });
  };

  return launched ? <WorkbenchApp onHome={() => go(false)} /> : <Landing onLaunch={() => go(true)} />;
}

function WorkbenchApp({ onHome }: { onHome: () => void }) {
  const wb = useWorkbench();
  const [tab, setTab] = useState<TabId>("treasury");

  return (
    <div className="mx-auto min-h-screen max-w-[calc(50vw+640px)] px-4 py-8 sm:px-6 lg:px-8">
      <Header onReset={wb.resetDemo} onHome={onHome} />

      {!wb.configured ? (
        <SetupRequired />
      ) : (
        <>
          <KeyStrip wb={wb} />

          <nav className="mb-6 flex flex-wrap gap-x-1 border-b border-white/10">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`-mb-px border-b-2 px-4 py-2.5 text-sm transition-colors ${
                  tab === t.id
                    ? "border-emerald-400 text-slate-50"
                    : "border-transparent text-slate-400 hover:text-slate-200"
                }`}
              >
                {t.label}
                {t.steps && <span className="mono ml-2 text-[10px] text-slate-500">{t.steps}</span>}
              </button>
            ))}
          </nav>

          {tab === "scanner" ? (
            <Scanner wb={wb} />
          ) : (
            <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
              <div className="space-y-5">
                {tab === "treasury" && (
                  <>
                    <StepReadiness wb={wb} />
                    <StepMldsa wb={wb} />
                    <StepDeploy wb={wb} />
                    <StepPolicy wb={wb} />
                    <StepAgent wb={wb} />
                  </>
                )}
                {tab === "keys" && (
                  <>
                    <StepPasskey wb={wb} />
                    <StepThreshold wb={wb} />
                    <StepGuardians wb={wb} />
                    <StepQuantumLock wb={wb} />
                    <StepFreeze wb={wb} />
                  </>
                )}
                {tab === "fleet" && (
                  <>
                    <StepRegistry wb={wb} />
                    <StepUpgrade wb={wb} />
                  </>
                )}
              </div>
              <aside className="space-y-5 xl:sticky xl:top-6 xl:self-start">
                <VaultInspector wb={wb} />
                <TxFeed entries={wb.txLog} />
              </aside>
            </div>
          )}
        </>
      )}
    </div>
  );
}
