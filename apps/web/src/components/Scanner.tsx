import { useState } from "react";
import { Radar } from "lucide-react";
import type { Workbench } from "../hooks/useWorkbench";
import { factoryVaults, scanAddresses, type Exposure, type ScanResult } from "../lib/scanner";
import { shortAddress } from "../lib/util";
import { Button, Card, Copyable, Field, Figure, inputClass } from "./ui";

const LABEL: Record<Exposure, { text: string; cls: string; bar: string }> = {
  exposed: { text: "Quantum exposed", cls: "bad", bar: "bg-rose-500" },
  hybrid: { text: "Migrated · hybrid", cls: "warn", bar: "bg-amber-400" },
  locked: { text: "Quantum-locked", cls: "ok", bar: "bg-emerald-400" },
  unknown: { text: "Unknown contract", cls: "", bar: "bg-slate-500" },
  invalid: { text: "Invalid", cls: "", bar: "bg-slate-600" },
};
const ORDER: Exposure[] = ["exposed", "hybrid", "locked", "unknown", "invalid"];

export function Scanner({ wb }: { wb: Workbench }) {
  const [text, setText] = useState(
    [wb.operator.publicKey(), wb.agent.publicKey(), wb.merchant, ...wb.vaults.map((v) => v.address)].join("\n"),
  );
  const [results, setResults] = useState<ScanResult[]>([]);
  const [scanning, setScanning] = useState(false);

  const run = async () => {
    setResults([]);
    setScanning(true);
    try {
      await scanAddresses(text.split(/[\s,]+/), (r) => setResults((prev) => [...prev, r]));
    } finally {
      setScanning(false);
    }
  };

  const counts = Object.fromEntries(ORDER.map((k) => [k, results.filter((r) => r.exposure === k).length])) as Record<Exposure, number>;
  const total = results.length;
  const exposedXlm = results.filter((r) => r.exposure === "exposed").reduce((sum, r) => sum + (r.xlm ?? 0), 0);

  return (
    <div className="space-y-5">
      <Card className="p-5 sm:p-6">
        <div className="kicker mb-1">Public good · network scanner</div>
        <h2 className="display-m text-slate-50">Quantum exposure scanner</h2>
        <p className="mt-1 max-w-2xl text-[12.5px] leading-relaxed text-slate-400">
          Paste any list of Stellar addresses. Accounts are Ed25519 and so exposed. Contracts are checked against the
          on-chain Bastione registry and read live: a vault is reported as hybrid or quantum-locked. Other contracts are
          marked unknown, because this tool has no way to judge their signers.
        </p>
        <div className="mt-4">
          <Field label="Addresses (G… accounts or C… contracts, one per line)">
            <textarea
              className={`${inputClass} mono h-36 resize-y text-xs leading-relaxed`}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </Field>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button onClick={run} disabled={scanning || !text.trim()}>
            <Radar className="h-4 w-4" /> {scanning ? `Scanning… ${results.length}` : "Scan"}
          </Button>
          <Button
            variant="outline"
            disabled={scanning}
            onClick={async () => {
              const vaults = await factoryVaults().catch(() => []);
              setText((prev) => [...new Set([...prev.split(/\s+/).filter(Boolean), ...vaults])].join("\n"));
            }}
          >
            Add every vault from the factory
          </Button>
        </div>
      </Card>

      {total > 0 && (
        <Figure caption="Exposure by address" meta={`${total} scanned`}>
          <div className="flex h-3 w-full overflow-hidden border border-white/10">
            {ORDER.filter((k) => counts[k] > 0).map((k) => (
              <div key={k} className={LABEL[k].bar} style={{ width: `${(counts[k] / total) * 100}%` }} title={`${LABEL[k].text}: ${counts[k]}`} />
            ))}
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {(["exposed", "hybrid", "locked", "unknown"] as Exposure[]).map((k) => (
              <div key={k} className="border border-white/10 px-3 py-3">
                <div className="mono text-2xl font-semibold text-slate-100">{counts[k]}</div>
                <div className="mt-1 flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-slate-500">
                  <span className={`h-2 w-2 ${LABEL[k].bar}`} /> {LABEL[k].text}
                </div>
              </div>
            ))}
          </div>
          {exposedXlm > 0 && (
            <p className="mt-3 font-mono text-[11px] text-slate-400">
              {exposedXlm.toLocaleString()} XLM sits behind Ed25519 keys in the scanned accounts.
            </p>
          )}
        </Figure>
      )}

      {total > 0 && (
        <Card className="overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 font-mono text-[10px] uppercase tracking-[0.12em] text-slate-500">
                <th className="px-4 py-2.5 font-medium">Address</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="hidden px-4 py-2.5 font-medium sm:table-cell">Detail</th>
              </tr>
            </thead>
            <tbody>
              {results.map((r) => (
                <tr key={r.address} className="border-b border-white/[0.06] last:border-0">
                  <td className="px-4 py-2.5">
                    <Copyable value={r.address} display={shortAddress(r.address, 8, 6)} />
                  </td>
                  <td className="px-4 py-2.5">
                    <span className={`stamp flat ${LABEL[r.exposure].cls}`}>{LABEL[r.exposure].text}</span>
                  </td>
                  <td className="hidden px-4 py-2.5 text-slate-400 sm:table-cell">{r.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
