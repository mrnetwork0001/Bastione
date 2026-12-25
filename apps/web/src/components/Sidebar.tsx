import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { NETWORK } from "../config";
import type { Workbench } from "../hooks/useWorkbench";
import { server } from "../lib/stellar";
import { formatXlm, shortAddress } from "../lib/util";
import { WalletModal } from "./WalletModal";
import { GlyphAgent, GlyphCheck, GlyphHome, GlyphKey, GlyphLock, GlyphOverview, GlyphReset, GlyphScan, GlyphUpgrade, GlyphVault, GlyphWallet, type Glyph } from "./icons";

export type ViewId = "overview" | "setup" | "agents" | "signers" | "lock" | "fleet" | "scanner";

/** The twelve workbench steps. Several related steps share one page. */
export type StepKey =
  | "readiness"
  | "key"
  | "vaults"
  | "policy"
  | "agent"
  | "passkey"
  | "threshold"
  | "guardians"
  | "lock"
  | "freeze"
  | "registry"
  | "upgrade";

export interface NavItem {
  id: ViewId;
  label: string;
  icon: Glyph;
  /** One line under the page title. */
  blurb: string;
  /** Steps shown on this page, in order. Empty for pages that are not steps. */
  steps: Array<{ key: StepKey; n: number; label: string }>;
}

export const OVERVIEW: NavItem = {
  id: "overview",
  label: "Overview",
  icon: GlyphOverview,
  blurb: "Demo accounts, progress and deployed contracts.",
  steps: [],
};

export const PAGES: NavItem[] = [
  {
    id: "setup",
    label: "Vaults",
    icon: GlyphVault,
    blurb: "Check an account's exposure, make a post-quantum key, and deploy vaults.",
    steps: [
      { key: "readiness", n: 1, label: "Readiness check" },
      { key: "key", n: 2, label: "ML-DSA-65 key" },
      { key: "vaults", n: 3, label: "Deploy vaults" },
    ],
  },
  {
    id: "agents",
    label: "Agents",
    icon: GlyphAgent,
    blurb: "Give an agent a budgeted session, then watch the policy pass and refuse spends.",
    steps: [
      { key: "policy", n: 4, label: "Agent session" },
      { key: "agent", n: 5, label: "Spend and paid calls" },
    ],
  },
  {
    id: "signers",
    label: "Signers",
    icon: GlyphKey,
    blurb: "Who can sign for the vault: a passkey, several ML-DSA root keys, and guardians.",
    steps: [
      { key: "passkey", n: 6, label: "Passkey" },
      { key: "threshold", n: 7, label: "M-of-N root" },
      { key: "guardians", n: 8, label: "Guardians" },
    ],
  },
  {
    id: "lock",
    label: "Lock and recovery",
    icon: GlyphLock,
    blurb: "Retire the classical keys for good, and recover from a lost or stolen root.",
    steps: [
      { key: "lock", n: 9, label: "Quantum Lock" },
      { key: "freeze", n: 10, label: "Freeze and recover" },
    ],
  },
  {
    id: "fleet",
    label: "Fleet",
    icon: GlyphUpgrade,
    blurb: "Publish what the vault enforces, and upgrade every vault from one place.",
    steps: [
      { key: "registry", n: 11, label: "Readiness registry" },
      { key: "upgrade", n: 12, label: "Fleet upgrade" },
    ],
  },
];

export const SCANNER: NavItem = {
  id: "scanner",
  label: "Exposure scanner",
  icon: GlyphScan,
  blurb: "Classify any list of Stellar addresses.",
  steps: [],
};

export const ALL_ITEMS: NavItem[] = [OVERVIEW, ...PAGES, SCANNER];
export const TOTAL_STEPS = PAGES.reduce((n, p) => n + p.steps.length, 0);

const SIDEBAR_KEY = "bastione.sidebar";

/** Sidebar state lives on <html data-sb>, so CSS drives the layout. Remembered per browser. */
export function useSidebarCollapsed(): [boolean, () => void] {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      const saved = localStorage.getItem(SIDEBAR_KEY);
      if (saved) return saved === "collapsed";
    } catch {
      /* storage unavailable */
    }
    return window.innerWidth < 1280;
  });
  useEffect(() => {
    document.documentElement.dataset.sb = collapsed ? "collapsed" : "expanded";
    return () => {
      delete document.documentElement.dataset.sb;
    };
  }, [collapsed]);
  const toggle = useCallback(() => {
    setCollapsed((c) => {
      try {
        localStorage.setItem(SIDEBAR_KEY, c ? "expanded" : "collapsed");
      } catch {
        /* ignore */
      }
      return !c;
    });
  }, []);
  return [collapsed, toggle];
}

/** Which steps are complete, read from live vault and fleet state. */
export function stepDone(wb: Workbench): Partial<Record<StepKey, boolean>> {
  const view = wb.currentView;
  const st = view?.status;
  return {
    key: true,
    readiness: wb.vaults.length > 0,
    freeze: Boolean(st?.frozen),
    vaults: wb.vaults.length > 0,
    policy: Boolean(view?.policy?.active),
    agent: Boolean(view?.policy && view.policy.spent_in_window > 0n),
    passkey: Boolean(st?.has_passkey),
    threshold: Boolean(st && st.root_threshold > 1),
    guardians: Boolean(st && st.guardian_count > 0),
    lock: Boolean(st?.quantum_locked),
    registry: Boolean(view?.attestation),
    upgrade: wb.vaults.length > 0 && wb.vaults.every((v) => wb.vaultViews[v.address]?.status?.version === 2),
  };
}

/** Steps judged by vault state that a later step can undo: recovery resets the
 * root to 1-of-1, unfreezing clears the freeze, and Quantum Lock deletes the
 * passkey. Once seen done for a vault they stay done. */
const STICKY: StepKey[] = ["policy", "agent", "passkey", "threshold", "guardians", "lock", "freeze", "registry"];
export const DONE_PREFIX = "bastione.v2.done:";

function readDone(vault: string): StepKey[] {
  try {
    const v = JSON.parse(localStorage.getItem(DONE_PREFIX + vault) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

/** `stepDone`, plus the sticky steps this browser has already seen done for the selected vault. */
export function useStepDone(wb: Workbench): Partial<Record<StepKey, boolean>> {
  const live = stepDone(wb);
  const vault = wb.currentView?.record.address ?? "";
  const stored = vault ? readDone(vault) : [];
  const fresh = STICKY.filter((k) => live[k] && !stored.includes(k));
  const freshKey = fresh.join(",");

  useEffect(() => {
    if (!vault || !freshKey) return;
    try {
      localStorage.setItem(DONE_PREFIX + vault, JSON.stringify([...new Set([...readDone(vault), ...freshKey.split(",")])]));
    } catch {
      /* the live state still shows */
    }
  }, [vault, freshKey]);

  const merged = { ...live };
  for (const k of stored) if (STICKY.includes(k)) merged[k] = true;
  return merged;
}

/** Live network tip: the latest ledger number, polled every 5 s (as Qorva shows its chain height). */
function usePulse(): { ledger: number | null; ok: boolean } {
  const [pulse, setPulse] = useState<{ ledger: number | null; ok: boolean }>({ ledger: null, ok: true });
  useEffect(() => {
    let live = true;
    const tick = async () => {
      try {
        const res = await server.getLatestLedger();
        if (live) setPulse({ ledger: res.sequence, ok: true });
      } catch {
        if (live) setPulse((p) => ({ ...p, ok: false }));
      }
    };
    void tick();
    const id = setInterval(tick, 5000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, []);
  return pulse;
}

/** The menu, with one highlight that glides to the hovered link and settles on the current page. */
function GlideNav({ dep, children }: { dep: string; children: ReactNode }) {
  const nav = useRef<HTMLElement>(null);
  const [box, setBox] = useState({ y: 0, h: 0, on: false });
  const toEl = (el: Element | null) => {
    const n = nav.current;
    if (!n || !(el instanceof HTMLElement)) return setBox((b) => ({ ...b, on: false }));
    const r = el.getBoundingClientRect();
    const nr = n.getBoundingClientRect();
    setBox({ y: r.top - nr.top + n.scrollTop, h: r.height, on: true });
  };
  const toActive = () => toEl(nav.current?.querySelector(".sb-link.is-active") ?? null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(toActive, [dep]);
  // Collapsing or expanding moves every link: follow the current page.
  useLayoutEffect(() => {
    const n = nav.current;
    if (!n || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => toActive());
    ro.observe(n);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <nav
      ref={nav}
      className="sb-nav"
      aria-label="Workbench"
      onPointerOver={(e) => {
        const a = (e.target as Element).closest(".sb-link");
        if (a) toEl(a);
      }}
      onPointerLeave={toActive}
    >
      <span aria-hidden className="sb-glide" style={{ transform: `translateY(${box.y}px)`, height: box.h, opacity: box.on ? 1 : 0 }} />
      {children}
    </nav>
  );
}

function SideLink({ item, active, doneCount, onSelect }: { item: NavItem; active: boolean; doneCount: number; onSelect: (id: ViewId) => void }) {
  const total = item.steps.length;
  const complete = total > 0 && doneCount === total;
  return (
    <button
      type="button"
      onClick={() => onSelect(item.id)}
      aria-current={active ? "page" : undefined}
      data-tip={total ? `${item.label} · ${doneCount}/${total}` : item.label}
      className={`sb-link ${active ? "is-active" : ""}`}
    >
      <item.icon className="sb-glyph" />
      <span className="sb-label flex-1 text-left">{item.label}</span>
      {total > 0 && (
        <span className={`sb-step sb-label ${complete ? "is-done" : ""}`}>
          {complete ? <GlyphCheck className="h-3 w-3" /> : `${doneCount}/${total}`}
        </span>
      )}
      {complete && <span className="sb-dot" aria-hidden />}
    </button>
  );
}

export function Sidebar({
  wb,
  view,
  onSelect,
  onHome,
  open,
  onClose,
}: {
  wb: Workbench;
  view: ViewId;
  onSelect: (id: ViewId) => void;
  onHome: () => void;
  /** Drawer state on screens narrower than 1024 px. */
  open: boolean;
  onClose: () => void;
}) {
  const [collapsed, toggle] = useSidebarCollapsed();
  const [walletOpen, setWalletOpen] = useState(false);
  const done = useStepDone(wb);
  const st = wb.currentView?.status;
  const pulse = usePulse();
  const tip = !pulse.ok ? "unreachable" : pulse.ledger ? `#${pulse.ledger.toLocaleString()}` : "checking";
  const pick = (id: ViewId) => {
    onSelect(id);
    onClose();
  };

  return (
    <>
      {open && <div className="sb-scrim" onClick={onClose} aria-hidden />}
      <aside className={`app-sidebar ${open ? "is-open" : ""}`} aria-label="Workbench navigation">
        <div className="sb-head">
          <button type="button" onClick={onHome} className="sb-brand" aria-label="Back to the landing page">
            <span className="crest-logo" aria-hidden />
            <span className="sb-label sb-wordmark">Bastione</span>
          </button>
        </div>
        <button
          type="button"
          onClick={toggle}
          className="sb-collapse"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!collapsed}
        >
          <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden>
            <path d="M10 3.5 5.5 8l4.5 4.5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>

        <GlideNav dep={`${view}:${collapsed ? "c" : "e"}`}>
          <ul>
            {ALL_ITEMS.map((i) => (
              <li key={i.id} className={i.id === "scanner" ? "sb-sep" : undefined}>
                <SideLink item={i} active={view === i.id} doneCount={i.steps.filter((x) => done[x.key]).length} onSelect={pick} />
              </li>
            ))}
          </ul>
        </GlideNav>

        <div className="sb-foot">
          <p className="sb-net" data-tip={`${NETWORK.name} · ${tip}`}>
            <span className={`live-dot ${pulse.ok ? "" : "is-down"}`} aria-hidden />
            <span className="sb-label flex-1">{NETWORK.name}</span>
            <span className="sb-label text-slate-200">{tip}</span>
          </p>

          <div className="sb-vault sb-full">
            {wb.vaults.length === 0 ? (
              <button type="button" className="sb-vault-empty" onClick={() => pick("setup")}>
                No vault yet. Deploy one
              </button>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2">
                  <select
                    className="sb-vault-select"
                    value={wb.selectedVault}
                    onChange={(e) => wb.selectVault(e.target.value)}
                    aria-label="Selected vault"
                  >
                    {wb.vaults.map((v) => (
                      <option key={v.address} value={v.address}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                  {st && (
                    <span className={`stamp flat ${st.frozen ? "bad" : st.quantum_locked ? "ok" : "warn"}`}>
                      {st.frozen ? "Frozen" : st.quantum_locked ? "Locked" : "Hybrid"}
                    </span>
                  )}
                </div>
                <div className="mono mt-2 flex items-center justify-between text-[11px] text-slate-400">
                  <span>{shortAddress(wb.selectedVault, 6, 5)}</span>
                  <span className="text-slate-200">{formatXlm(wb.currentView?.balance ?? 0n)} XLM</span>
                </div>
                {st && (
                  <div className="mono mt-1 text-[10.5px] text-slate-500">
                    root {st.root_threshold}-of-{st.root_key_count} · v{st.version}
                  </div>
                )}
              </>
            )}
          </div>
          <div className="sb-mini">
            <button type="button" className="sb-icon-btn" data-tip={st ? `${wb.currentView?.record.label}: ${st.frozen ? "frozen" : st.quantum_locked ? "locked" : "hybrid"}` : "No vault"} onClick={() => pick("setup")} aria-label="Vaults">
              <GlyphVault className="sb-glyph" />
            </button>
          </div>

          <button
            type="button"
            className={`sb-wallet ${wb.walletConnected ? "is-on" : ""}`}
            data-tip={wb.walletConnected ? `${wb.walletName}: ${shortAddress(wb.operator.publicKey(), 4, 4)}` : "Connect a wallet"}
            onClick={() => setWalletOpen(true)}
          >
            <GlyphWallet className="h-3.5 w-3.5 shrink-0" />
            <span className="sb-label flex-1 text-left">
              {wb.walletConnected ? shortAddress(wb.operator.publicKey(), 5, 5) : "Connect wallet"}
            </span>
            <span className="sb-label sb-wallet-note">{wb.walletConnected ? wb.walletName : "optional"}</span>
          </button>

          {walletOpen && <WalletModal wb={wb} onClose={() => setWalletOpen(false)} />}

          <div className="sb-row">
            <button type="button" className="sb-foot-btn" data-tip="Landing page" onClick={onHome}>
              <GlyphHome className="h-3.5 w-3.5" /> <span className="sb-label">Home</span>
            </button>
            <button type="button" className="sb-foot-btn" data-tip="Reset demo keys" onClick={wb.resetDemo}>
              <GlyphReset className="h-3.5 w-3.5" /> <span className="sb-label">Reset</span>
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
