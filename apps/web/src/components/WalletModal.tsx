import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { NETWORK } from "../config";
import type { Workbench } from "../hooks/useWorkbench";
import { detectWallets, WALLETS, type WalletId } from "../lib/wallet";
import { shortAddress } from "../lib/util";

type Found = Record<WalletId, boolean>;

/** The wallet picker: every supported wallet, whether this browser has it, and a way to connect or get it. */
export function WalletModal({ wb, onClose }: { wb: Workbench; onClose: () => void }) {
  const [found, setFound] = useState<Found | null>(null);
  const [busy, setBusy] = useState<WalletId | null>(null);
  const panel = useRef<HTMLDivElement>(null);

  const scan = () => {
    setFound(null);
    void detectWallets().then(setFound);
  };

  useEffect(() => {
    wb.clearWalletError();
    scan();
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const connect = async (id: WalletId) => {
    setBusy(id);
    const ok = await wb.connect(id);
    setBusy(null);
    if (ok) onClose();
  };

  const detected = found ? WALLETS.filter((w) => found[w.id]).length : 0;

  return createPortal(
    <div className="wm-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="wm-panel" role="dialog" aria-modal="true" aria-labelledby="wm-title" tabIndex={-1} ref={panel}>
        <div className="wm-head">
          <div>
            <div className="kicker">Ed25519 root</div>
            <h2 id="wm-title" className="wm-title">
              Connect a wallet
            </h2>
          </div>
          <button type="button" className="wm-close" onClick={onClose} aria-label="Close">
            Close
          </button>
        </div>

        <p className="wm-lead">
          The wallet becomes the vault's classical root and signs deployments, Hybrid-mode root actions and
          Quantum Lock. Set it to {NETWORK.name} first. ML-DSA-65 and agent keys stay in this browser.
        </p>

        <div className="wm-status">
          <span>{found ? `${detected} of ${WALLETS.length} wallets detected` : "Checking this browser…"}</span>
          <button type="button" className="wm-link" onClick={scan}>
            Check again
          </button>
        </div>

        <ul className="wm-list">
          {WALLETS.map((w) => {
            const here = found?.[w.id];
            const current = wb.walletConnected && wb.walletName === w.name;
            return (
              <li key={w.id} className={`wm-row ${here ? "is-here" : ""}`}>
                <span className="wm-mark" aria-hidden>
                  {w.name.slice(0, 1).toUpperCase()}
                </span>
                <span className="wm-meta">
                  <span className="wm-name">{w.name}</span>
                  <span className="wm-note">{current ? shortAddress(wb.operator.publicKey(), 6, 6) : w.note}</span>
                </span>
                <span className={`wm-state ${here ? "is-here" : ""}`}>
                  {found === null ? "checking" : current ? "connected" : here ? "detected" : "not installed"}
                </span>
                {found === null ? (
                  <span className="wm-wait" aria-hidden />
                ) : current ? (
                  <button type="button" className="pill-ghost pill-sm" onClick={() => void wb.disconnect()}>
                    Disconnect
                  </button>
                ) : here ? (
                  <button type="button" className="pill pill-sm" disabled={busy !== null} onClick={() => void connect(w.id)}>
                    {busy === w.id ? "Waiting…" : "Connect"}
                  </button>
                ) : (
                  <a className="pill-ghost pill-sm" href={w.installUrl} target="_blank" rel="noreferrer">
                    Install
                  </a>
                )}
              </li>
            );
          })}

          <li className="wm-row is-here">
            <span className="wm-mark" aria-hidden>
              B
            </span>
            <span className="wm-meta">
              <span className="wm-name">Built-in demo key</span>
              <span className="wm-note">Generated in this browser. Nothing to install.</span>
            </span>
            <span className={`wm-state ${wb.walletConnected ? "" : "is-here"}`}>{wb.walletConnected ? "available" : "in use"}</span>
            {wb.walletConnected ? (
              <button type="button" className="pill-ghost pill-sm" onClick={() => void wb.disconnect()}>
                Use
              </button>
            ) : (
              <button type="button" className="pill-ghost pill-sm" onClick={onClose}>
                Keep
              </button>
            )}
          </li>
        </ul>

        {wb.walletError && <p className="wm-error">{wb.walletError}</p>}

        <p className="wm-foot">After installing a wallet, reload this page so it can be detected.</p>
      </div>
    </div>,
    document.body,
  );
}
