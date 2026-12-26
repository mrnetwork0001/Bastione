import React from "react";
import { AbsoluteFill, Freeze, OffthreadVideo, interpolate, staticFile, useCurrentFrame } from "remotion";
import { C, mono, sans } from "../theme";
import { PAGE, clip, markOf, rectOf, type Rect } from "../ui/Footage";
import { clamp, pop, ramp, soft } from "../ui/motion";
import { Fill, Float, Head, Kicker, LiveDot, Mono, Stamp, useCue } from "./common";

const URL = "bastione.vercel.app";
const BW = 1440, BL = 240, BT = 150;

/** An event in a recorded clip (a mark from capture.mjs) that must land on scene frame `at`. */
export interface Beat { clip: string; mark: string; at: number }
/** A camera keyframe in scene frames: centre on a rect (page CSS px, or a rect name in the clip) at zoom z. */
export interface Cam { f: number; rect?: Rect | string; z?: number; dy?: number; dx?: number }

const PRE = 30; // frames of the clip shown before each beat (the pointer gliding in)
const XF = 6; // crossfade at a cut

/** Which clip frame shows at scene frame f: play forward from each beat, cut to the next PRE frames before it. */
function source(f: number, beats: Beat[]) {
  const b = beats;
  let i = 0;
  while (i + 1 < b.length && f >= b[i + 1].at - PRE) i++;
  const cur = b[i];
  const m = markOf(cur.clip, cur.mark);
  const c = clip(cur.clip);
  const last = c ? c.durationFrames - 2 : 0;
  let cf = m + (f - cur.at);
  // do not run into the next beat's event early: hold before it
  if (i + 1 < b.length && b[i + 1].clip === cur.clip) cf = Math.min(cf, markOf(cur.clip, b[i + 1].mark) - PRE);
  return { clip: cur.clip, frame: Math.max(0, Math.min(last, Math.round(cf))), i, cutAt: i > 0 ? b[i].at - PRE : -999 };
}

function camAt(f: number, cams: Cam[], clipName: string) {
  const pts = cams.map((c) => {
    const r = typeof c.rect === "string" ? rectOf(clipName, c.rect) : c.rect;
    return { f: c.f, z: c.z ?? (r ? 1.4 : 1), cx: (r ? r.x + r.w / 2 : PAGE.w / 2) + (c.dx ?? 0), cy: (r ? r.y + r.h / 2 : PAGE.h / 2) + (c.dy ?? 0) };
  });
  if (!pts.length) return { z: 1, cx: PAGE.w / 2, cy: PAGE.h / 2 };
  if (f <= pts[0].f) return pts[0];
  for (let i = 1; i < pts.length; i++) {
    if (f <= pts[i].f) {
      const a = pts[i - 1], b = pts[i];
      const t = interpolate(f, [a.f, b.f], [0, 1], { ...clamp, easing: soft });
      return { z: a.z + (b.z - a.z) * t, cx: a.cx + (b.cx - a.cx) * t, cy: a.cy + (b.cy - a.cy) * t };
    }
  }
  return pts[pts.length - 1];
}

const Frame: React.FC<{ name: string; frame: number }> = ({ name, frame }) => {
  const c = clip(name);
  if (!c) return <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", fontFamily: sans, color: C.faint, fontSize: 28 }}>footage “{name}” pending</AbsoluteFill>;
  return <Freeze frame={frame}><OffthreadVideo src={staticFile(c.file)} muted style={{ width: PAGE.w, height: PAGE.h }} /></Freeze>;
};

/** A browser window playing the live-app recordings, cut to the beats, with an easing camera. */
export const Screen: React.FC<{ beats: Beat[]; cams?: Cam[]; url?: string; width?: number; left?: number; top?: number; enter?: number; dim?: number }> = ({ beats, cams = [], url = URL, width = BW, left = BL, top = BT, enter = 0, dim = 0 }) => {
  const f = useCurrentFrame();
  const s = source(f, beats);
  const prev = s.i > 0 && f < s.cutAt + XF ? source(s.cutAt - 1, beats) : null;
  const xf = prev ? interpolate(f, [s.cutAt, s.cutAt + XF], [0, 1], clamp) : 1;
  const bar = 40;
  const vh = (width * PAGE.h) / PAGE.w;
  const k = width / PAGE.w;
  const cam = camAt(f, cams, s.clip);
  const z = cam.z;
  const tx = Math.min(0, Math.max(width - PAGE.w * k * z, width / 2 - cam.cx * k * z));
  const ty = Math.min(0, Math.max(vh - PAGE.h * k * z, vh / 2 - cam.cy * k * z));
  const inP = ramp(f, enter, enter + 18, soft);
  return (
    <div style={{
      position: "absolute", left, top, width, height: vh + bar, borderRadius: 4, overflow: "hidden", background: C.night,
      boxShadow: `0 0 0 1px ${C.ruleStrong}, 0 50px 110px rgba(0,0,0,0.6), 0 0 120px rgba(212,242,74,0.06)`,
      opacity: inP, transform: `translateY(${(1 - inP) * 40}px) scale(${0.97 + 0.03 * inP})`,
    }}>
      <div style={{ height: bar, display: "flex", alignItems: "center", gap: 9, padding: "0 16px", background: C.panel, borderBottom: `1px solid ${C.rule}` }}>
        {[0, 1, 2].map((i) => <span key={i} style={{ width: 10, height: 10, borderRadius: 5, background: "rgba(236,237,238,0.16)" }} />)}
        <div style={{ marginLeft: 14, flex: 1, height: 25, borderRadius: 3, background: "rgba(236,237,238,0.05)", display: "flex", alignItems: "center", padding: "0 12px", fontFamily: mono, fontSize: 14, color: "rgba(236,237,238,0.62)" }}>
          <span style={{ width: 7, height: 7, background: C.acc, marginRight: 10 }} />{url}
          <span style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 8, color: C.acc, fontSize: 12, letterSpacing: "0.14em" }}><LiveDot /> LIVE · STELLAR TESTNET</span>
        </div>
      </div>
      <div style={{ position: "relative", width, height: vh, overflow: "hidden" }}>
        <div style={{ position: "absolute", left: 0, top: 0, width: PAGE.w, height: PAGE.h, transformOrigin: "0 0", transform: `translate(${tx}px, ${ty}px) scale(${k * z})` }}>
          {prev && <AbsoluteFill><Frame name={prev.clip} frame={prev.frame} /></AbsoluteFill>}
          <AbsoluteFill style={{ opacity: xf }}><Frame name={s.clip} frame={s.frame} /></AbsoluteFill>
        </div>
        {dim > 0 && <AbsoluteFill style={{ background: `rgba(10,11,13,${dim})` }} />}
      </div>
    </div>
  );
};

/** A note that names a contract error, the way the feed shows a revert. */
const Refused: React.FC<{ at: number; out?: number; x: number; y: number; code: string; what: string }> = ({ at, out, x, y, code, what }) => (
  <Float at={at} out={out} x={x} y={y} tone="bad" w={560}>
    <Kicker color={C.bad}>Refused on-chain</Kicker>
    <div style={{ fontFamily: mono, fontSize: 34, color: C.paper, marginTop: 10 }}>{code}</div>
    <div style={{ fontSize: 21, color: C.muted, marginTop: 6 }}>{what}</div>
  </Float>
);
const Passed: React.FC<{ at: number; out?: number; x: number; y: number; title: string; sub?: string; w?: number }> = ({ at, out, x, y, title, sub, w = 520 }) => (
  <Float at={at} out={out} x={x} y={y} tone="ok" w={w}>
    <Kicker>Confirmed on Testnet</Kicker>
    <div style={{ fontSize: 32, fontWeight: 600, color: C.paper, marginTop: 10, letterSpacing: "-0.02em" }}>{title}</div>
    {sub && <div style={{ fontSize: 21, color: C.muted, marginTop: 6 }}>{sub}</div>}
  </Float>
);

const NX = 1220; // notes sit over the right side of the window, where the feed is

export const Deploy: React.FC = () => {
  const cue = useCue("deploy");
  const beats: Beat[] = [
    { clip: "landing", mark: "landing_pulse", at: 26 },
    { clip: "wallet", mark: "wallet_open", at: cue("No") - 6 },
    { clip: "deploy", mark: "deploy_fund1", at: cue("Fund") },
    { clip: "deploy", mark: "deploy_click", at: cue("deploy", 0) + 4 },
    { clip: "deploy", mark: "deploy_done", at: cue("real") },
  ];
  return (
    <Fill tone="dark">
      <Head kicker="The live app" title="bastione.vercel.app" />
      <Screen beats={beats} cams={[
        { f: 0, z: 1 },
        { f: cue("No") - 8, z: 1 },
        { f: cue("No") + 6, rect: "modal", z: 1.25 },
        { f: cue("Fund") - 30, rect: "modal", z: 1.25 },
        { f: cue("Fund") - 10, z: 1 },
        { f: cue("real") - 10, z: 1 },
        { f: cue("real") + 16, rect: "deploy_click", dy: -90, z: 1.3 },
      ]} />
      <Float at={cue("No") + 4} out={cue("Fund") - 14} x={NX} y={260} w={500}>
        <Kicker>No wallet needed</Kicker>
        <div style={{ fontSize: 26, fontWeight: 600, marginTop: 10, lineHeight: 1.3 }}>Demo keys are made in your browser. A wallet is optional.</div>
      </Float>
      <Float at={cue("Friendbot,") - 4} out={cue("deploy", 0) + 10} x={NX} y={300} w={460}>
        <Kicker>Friendbot</Kicker>
        <div style={{ fontSize: 26, fontWeight: 600, marginTop: 10 }}>Free Testnet XLM, no sign-up</div>
      </Float>
      <Passed at={cue("real") + 2} x={NX} y={260} title="Vault deployed" sub="A Soroban contract holding 200 XLM" />
    </Fill>
  );
};

export const Agent: React.FC = () => {
  const cue = useCue("agent");
  const beats: Beat[] = [
    { clip: "agent", mark: "agent_policy", at: cue("budget.") - 4 },
    { clip: "agent", mark: "agent_policy_done", at: cue("hundred") + 2 },
    { clip: "agent", mark: "agent_send", at: cue("pays") - 2 },
    { clip: "agent", mark: "agent_sent", at: cue("twenty-five.") + 6 },
    { clip: "agent", mark: "agent_try", at: cue("tries") },
    { clip: "agent", mark: "agent_refused", at: cue("refuses.") - 4 },
  ];
  return (
    <Fill tone="dark">
      <Head kicker="Agent spending" title={<>A budget the <span style={{ color: C.acc }}>contract</span> enforces</>} />
      <Screen beats={beats} cams={[
        { f: 0, z: 1 },
        { f: cue("budget.") - 10, rect: "agent_policy", dy: -90, z: 1.3 },
        { f: cue("pays") - 20, rect: "agent_send", dy: -90, z: 1.3 },
        { f: cue("refuses.") - 14, rect: "agent_send", dy: -90, z: 1.3 },
        { f: cue("refuses.") + 8, rect: "feed", z: 1.35 },
      ]} />
      <Float at={cue("hundred")} out={cue("pays") - 6} x={NX} y={250} w={480}>
        <Kicker>Agent session</Kicker>
        <div style={{ display: "grid", gridTemplateColumns: "1fr auto", rowGap: 10, marginTop: 14, fontSize: 25 }}>
          <span style={{ color: C.muted }}>Per day</span><b>100 XLM</b>
          <span style={{ color: C.muted }}>Per payment</span><b>90 XLM</b>
          <span style={{ color: C.muted }}>Session</span><b>1 hour</b>
        </div>
      </Float>
      <Passed at={cue("twenty-five.") + 8} out={cue("tries") - 4} x={NX} y={250} title="25 XLM paid" sub="75 XLM left in today's budget" />
      <Refused at={cue("refuses.") - 2} x={NX - 60} y={230} code="ExceedsDailyLimit" what="90 XLM would pass the 100 XLM day" />
      <In2 at={cue("chain.") - 4} x={NX - 60} y={430}><Stamp tone="ok" size={22}>Enforced by the chain, not the bot</Stamp></In2>
    </Fill>
  );
};

const In2: React.FC<{ at: number; x: number; y: number; children: React.ReactNode }> = ({ at, x, y, children }) => {
  const f = useCurrentFrame();
  const p = Math.min(1, pop(f, at));
  return <div style={{ position: "absolute", left: x, top: y, opacity: p, transform: `scale(${0.9 + 0.1 * p})`, transformOrigin: "0 50%", zIndex: 6 }}>{children}</div>;
};

export const Paid: React.FC = () => {
  const cue = useCue("paid");
  const beats: Beat[] = [
    { clip: "paid", mark: "paid_click", at: cue("payment") - 4 },
    { clip: "paid", mark: "paid_done", at: cue("transaction,") },
    { clip: "paid", mark: "paid_replay", at: cue("reused") - 4 },
    { clip: "paid", mark: "paid_refused", at: cue("refused.") - 2 },
  ];
  return (
    <Fill tone="dark">
      <Head kicker="Paid API calls · HTTP 402" title="Payment and receipt in one transaction" />
      <Screen beats={beats} cams={[{ f: 0, rect: "paid_click", dy: -90, z: 1.3 }, { f: cue("reused"), rect: "paid_click", dy: -90, z: 1.3 }, { f: cue("refused.") + 4, rect: "feed", z: 1.35 }]} />
      <Passed at={cue("transaction,") + 2} out={cue("reused") - 4} x={NX} y={260} title="Receipt recorded" sub="Readable on-chain by the API seller" />
      <Refused at={cue("refused.")} x={NX - 60} y={240} code="ReceiptAlreadyRecorded" what="A receipt pays for one call only" />
    </Fill>
  );
};

export const Signers: React.FC = () => {
  const cue = useCue("signers");
  const beats: Beat[] = [
    { clip: "signers", mark: "signers_root", at: cue("Add") },
    { clip: "signers", mark: "signers_root_done", at: cue("root") + 8 },
    { clip: "signers", mark: "signers_2of2", at: cue("require") + 6 },
    { clip: "signers", mark: "signers_2of2_done", at: cue("two", 1) + 6 },
    { clip: "signers", mark: "signers_guard", at: cue("appoint") + 2 },
    { clip: "signers", mark: "signers_done", at: cue("guardians.") + 8 },
  ];
  return (
    <Fill tone="dark">
      <Head kicker="Signers" title="Post-quantum keys and guardians" />
      <Screen beats={beats} cams={[{ f: 0, rect: "signers_root", dy: -90, z: 1.25 }, { f: cue("appoint") - 10, rect: "signers_root", dy: -90, z: 1.25 }, { f: cue("appoint") + 8, rect: "signers_guard", dy: -90, z: 1.3 }]} />
      <In2 at={cue("root") + 10} x={NX} y={250}><Stamp tone="ok" size={22}>ML-DSA-65 root key</Stamp></In2>
      <In2 at={cue("two", 1) + 8} x={NX} y={310}><Stamp tone="ok" size={22}>2 of 2 to sign</Stamp></In2>
      <In2 at={cue("guardians.") + 8} x={NX} y={370}><Stamp tone="ok" size={22}>3 guardians · 2 to recover</Stamp></In2>
    </Fill>
  );
};

export const Lock: React.FC = () => {
  const cue = useCue("lock");
  const beats: Beat[] = [
    { clip: "lock", mark: "lock_click", at: cue("Lock.") },
    { clip: "lock", mark: "lock_done", at: cue("retires") + 4 },
    { clip: "lock", mark: "lock_ed", at: cue("original") },
    { clip: "lock", mark: "lock_ed_refused", at: cue("refused.", 0) - 2 },
    { clip: "lock", mark: "lock_short", at: cue("One", 1) },
    { clip: "lock", mark: "lock_short_refused", at: cue("refused.", 1) - 2 },
    { clip: "lock", mark: "lock_send", at: cue("Two") },
    { clip: "lock", mark: "lock_sent", at: cue("money") },
  ];
  return (
    <Fill tone="dark">
      <Head kicker="Quantum Lock" title={<>Retire every classical key, <span style={{ color: C.acc }}>for good</span></>} />
      <Screen beats={beats} cams={[
        { f: 0, rect: "checklist", z: 1.25 },
        { f: cue("Lock.") - 8, rect: "lock_click", dy: -90, z: 1.2 },
        { f: cue("original") - 10, rect: "lock_ed", dy: -90, z: 1.25 },
        { f: cue("money") - 10, rect: "lock_ed", dy: -90, z: 1.25 },
        { f: cue("money") + 10, rect: "feed", z: 1.35 },
      ]} />
      <In2 at={cue("retires") + 6} x={NX} y={250}><Stamp tone="ok" size={24}>Quantum locked</Stamp></In2>
      <Refused at={cue("refused.", 0)} out={cue("One", 1) - 4} x={NX - 60} y={320} code="QuantumLocked" what="The original Ed25519 key can no longer sign" />
      <Refused at={cue("refused.", 1)} out={cue("Two") - 4} x={NX - 60} y={320} code="ThresholdNotMet" what="One ML-DSA signature, two needed" />
      <Passed at={cue("money") + 2} x={NX - 60} y={320} w={580} title="Moved by 2 ML-DSA-65 signatures" sub="Each checked on-chain by Protocol 30's ml_dsa_65_verify" />
    </Fill>
  );
};

export const Recover: React.FC = () => {
  const cue = useCue("recover");
  const beats: Beat[] = [
    { clip: "recover", mark: "rec_freeze", at: cue("freezes") - 2 },
    { clip: "recover", mark: "rec_frozen", at: cue("vault,") + 2 },
    { clip: "recover", mark: "rec_try", at: cue("even") },
    { clip: "recover", mark: "rec_try_refused", at: cue("stops.") },
    { clip: "recover", mark: "rec_recover", at: cue("install") - 4 },
    { clip: "recover", mark: "rec_recovered", at: cue("lift") - 6 },
    { clip: "recover", mark: "rec_unfreeze", at: cue("lift") + 2 },
    { clip: "recover", mark: "rec_active", at: cue("freeze.") + 8 },
  ];
  return (
    <Fill tone="dark">
      <Head kicker="Guardians" title="Freeze at once. Recover with two of three." />
      <Screen beats={beats} cams={[{ f: 0, rect: "rec_freeze", dy: -90, z: 1.25 }, { f: cue("install") - 14, rect: "rec_freeze", dy: -90, z: 1.25 }, { f: cue("freeze.") + 4, rect: "rec_recover", dy: -90, z: 1.25 }]} />
      <In2 at={cue("vault,") + 4} x={NX} y={250}><Stamp tone="warn" size={24}>Frozen by 1 guardian</Stamp></In2>
      <Refused at={cue("stops.") + 2} out={cue("install") - 6} x={NX - 60} y={320} code="Frozen" what="Even the agent's in-budget spend stops" />
      <Passed at={cue("freeze.") + 10} x={NX - 60} y={320} title="New root installed" sub="Two guardians signed; the freeze is lifted" />
    </Fill>
  );
};

/** The governed fleet upgrade, drawn, with the real transactions from the end-to-end run. */
export const Fleet: React.FC = () => {
  const f = useCurrentFrame();
  const cue = useCue("fleet");
  const steps = [
    ["Propose v2", "8079c271…"],
    ["Second admin approves", "d77b585e…"],
    ["Timelock", "20 s"],
    ["Canary: Vault A first", "df31df08…"],
    ["Execute: every vault", "fcf864ee…"],
  ];
  const flip = cue("upgrades") + 6;
  return (
    <Fill tone="dark" glow={[60, 40]}>
      <Head kicker="Fleet" title="One governed upgrade for every vault" />
      <div style={{ position: "absolute", left: 120, top: 250, width: 760 }}>
        <Kicker color={C.muted}>Vaults on one factory</Kicker>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 14, marginTop: 22 }}>
          {Array.from({ length: 12 }, (_, i) => {
            const at = flip + i * 2 + (cue("all") - flip > 0 ? 0 : 0);
            const v2 = f >= at + 10;
            const p = ramp(f, i * 1.5, i * 1.5 + 12);
            return (
              <div key={i} style={{ height: 96, background: C.ink, boxShadow: `inset 0 0 0 1px ${v2 ? C.acc : C.ruleStrong}`, opacity: p, padding: "14px 16px", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
                <Mono size={15} color={C.muted}>VAULT {String(i + 1).padStart(2, "0")}</Mono>
                <span style={{ fontFamily: mono, fontSize: 28, color: v2 ? C.acc : C.secondary }}>v{v2 ? 2 : 1}</span>
              </div>
            );
          })}
        </div>
      </div>
      <div style={{ position: "absolute", left: 980, top: 250, width: 820 }}>
        <Kicker color={C.muted}>Governance, as run on Testnet</Kicker>
        <div style={{ marginTop: 22, display: "flex", flexDirection: "column", gap: 12 }}>
          {steps.map(([t, h], i) => {
            const at = cue("governed") - 6 + i * 9;
            const p = ramp(f, at, at + 14);
            const hot = (i === 2 && f >= cue("timelock")) || (i === 3 && f >= cue("canary.")) || (i < 2 && f >= at) || (i === 4 && f >= cue("canary.") + 14);
            return (
              <div key={t} style={{ opacity: p, transform: `translateX(${(1 - p) * 30}px)`, display: "flex", alignItems: "center", justifyContent: "space-between", padding: "18px 22px", background: C.ink, boxShadow: `inset 0 0 0 1px ${hot ? C.acc : C.ruleStrong}` }}>
                <span style={{ display: "flex", alignItems: "center", gap: 16, fontFamily: sans, fontSize: 28, fontWeight: 600, color: C.paper }}>
                  <span style={{ fontFamily: mono, fontSize: 18, color: C.acc }}>0{i + 1}</span>{t}
                </span>
                <Mono size={19} color={C.muted}>{h}</Mono>
              </div>
            );
          })}
        </div>
        <Mono size={16} color="rgba(155,161,169,0.7)" style={{ display: "block", marginTop: 18 }}>Transactions from pnpm demo:e2e, listed in docs/evidence/e2e-transactions.json</Mono>
      </div>
    </Fill>
  );
};
