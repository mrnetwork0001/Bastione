import { NETWORK } from "../config";
import type { TxEntry } from "../hooks/useWorkbench";
import { Card } from "./ui";
import { GlyphDone, GlyphExternal, GlyphFailed, GlyphPending, GlyphWarn } from "./icons";

export function TxFeed({ entries }: { entries: TxEntry[] }) {
  return (
    <Card className="p-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold tracking-tight text-slate-100">Transaction Feed</h2>
        <span className="text-[11px] text-slate-500">{entries.length} events</span>
      </div>

      {entries.length === 0 ? (
        <p className="text-xs text-slate-500">
          On-chain actions you take will appear here with their testnet transaction hashes.
        </p>
      ) : (
        <div className="scrollbar-thin max-h-[520px] space-y-2 overflow-y-auto pr-1">
          {entries.map((e) => (
            <div
              key={e.id}
              className="rounded-xl border border-slate-700/50 bg-slate-900/40 px-3 py-2.5"
            >
              <div className="flex items-start gap-2">
                <span className="mt-0.5 shrink-0">
                  {e.status === "pending" ? (
                    <GlyphPending className="h-3.5 w-3.5 animate-spin text-sky-300" />
                  ) : e.status === "success" ? (
                    <GlyphDone className="h-3.5 w-3.5 text-emerald-400" />
                  ) : e.status === "reverted" ? (
                    <GlyphWarn className="h-3.5 w-3.5 text-amber-400" />
                  ) : (
                    <GlyphFailed className="h-3.5 w-3.5 text-rose-400" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium leading-snug text-slate-200">
                    {e.label}
                  </div>
                  {e.detail && (
                    <div className="mt-0.5 break-words text-[11px] leading-relaxed text-slate-400">
                      {e.detail}
                    </div>
                  )}
                  {e.hash && (
                    <a
                      href={`${NETWORK.explorerUrl}/tx/${e.hash}`}
                      target="_blank"
                      rel="noreferrer"
                      className="mono mt-1 inline-flex items-center gap-1 text-[11px] text-emerald-300/90 hover:text-emerald-200"
                    >
                      {e.hash.slice(0, 12)}…{e.hash.slice(-8)}{" "}
                      <GlyphExternal className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
