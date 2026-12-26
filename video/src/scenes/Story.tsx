import React from "react";
import { AbsoluteFill, interpolate, random, useCurrentFrame } from "remotion";
import { C, mono, sans } from "../theme";
import { Words } from "../ui/Words";
import { clamp, expo, pop, ramp, soft } from "../ui/motion";
import { Body, Card, Em, Fill, H, In, Kicker, Lockup, Mono, Stamp, StellarLogo, useCue } from "./common";

const ADDR = "GDNC2PAYNOINL7PN2N4RESWHPCTTLE7XIHG37QT4SNEM6GBKE47F4X4Y";

/** A holding that flows into the one key. */
const Asset: React.FC<{ at: number; y: number; name: string; sub: string }> = ({ at, y, name, sub }) => {
  const f = useCurrentFrame();
  const p = ramp(f, at, at + 20);
  return (
    <div style={{ position: "absolute", left: 200, top: y, width: 520, opacity: p, transform: `translateX(${(1 - p) * -50}px)` }}>
      <Card style={{ padding: "20px 26px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div>
          <div style={{ fontFamily: sans, fontSize: 30, fontWeight: 600, color: C.paper, letterSpacing: "-0.02em" }}>{name}</div>
          <div style={{ fontFamily: mono, fontSize: 17, color: C.muted, marginTop: 4, letterSpacing: "0.04em" }}>{sub}</div>
        </div>
        <span style={{ width: 10, height: 10, background: C.acc }} />
      </Card>
    </div>
  );
};

/** A line from a holding to the key, with a dot travelling along it. */
const Wire: React.FC<{ y: number; at: number; toY: number }> = ({ y, at, toY }) => {
  const f = useCurrentFrame();
  const p = ramp(f, at, at + 26, soft);
  const x1 = 720, x2 = 1270;
  const d = `M ${x1} ${y} C ${x1 + 260} ${y}, ${x2 - 260} ${toY}, ${x2} ${toY}`;
  const t = ((f - at) % 50) / 50;
  const bx = (u: number) => (1 - u) ** 3 * x1 + 3 * (1 - u) ** 2 * u * (x1 + 260) + 3 * (1 - u) * u * u * (x2 - 260) + u ** 3 * x2;
  const by = (u: number) => (1 - u) ** 3 * y + 3 * (1 - u) ** 2 * u * y + 3 * (1 - u) * u * u * toY + u ** 3 * toY;
  return (
    <svg style={{ position: "absolute", inset: 0 }} width={1920} height={1080}>
      <path d={d} fill="none" stroke={C.acc} strokeOpacity={0.5 * p} strokeWidth={2} strokeDasharray="3 9" />
      {p >= 1 && <rect x={bx(t) - 5} y={by(t) - 5} width={10} height={10} fill={C.acc} />}
    </svg>
  );
};

export const Open: React.FC = () => {
  const f = useCurrentFrame();
  const cue = useCue("open");
  const keyAt = cue("single") - 4;
  const kp = pop(f, keyAt);
  const zoom = interpolate(f, [keyAt, keyAt + 40], [1, 1.06], { ...clamp, easing: soft });
  return (
    <Fill tone="dark" glow={[70, 50]}>
      <AbsoluteFill style={{ transform: `scale(${zoom})` }}>
        <In at={cue("Meet")} style={{ position: "absolute", left: 200, top: 120 }}>
          <Kicker>A scenario</Kicker>
          <H size={84} style={{ marginTop: 16 }}>Meet <Em>Elena.</Em></H>
          <Body size={30} style={{ marginTop: 10 }}>Treasurer of a tokenized fund on Stellar.</Body>
        </In>
        <Asset at={cue("Millions")} y={420} name="Tokenized T-bills" sub="FUND SHARES · ON STELLAR" />
        <Asset at={cue("Millions") + 8} y={560} name="USDC reserve" sub="STABLECOIN · ON STELLAR" />
        <Asset at={cue("Millions") + 16} y={700} name="Operating cash" sub="XLM · FEES AND PAYOUTS" />
        {[466, 606, 746].map((y, i) => <Wire key={y} y={y} toY={606} at={cue("every") + i * 4} />)}
        <div style={{ position: "absolute", left: 1270, top: 480, width: 460, opacity: Math.min(1, kp), transform: `scale(${0.8 + 0.2 * Math.min(1, kp)})`, transformOrigin: "0 50%" }}>
          <Card accent={C.warn} style={{ padding: "28px 32px" }}>
            <Kicker color={C.warn}>One key</Kicker>
            <div style={{ fontFamily: sans, fontSize: 46, fontWeight: 600, color: C.paper, marginTop: 12, letterSpacing: "-0.03em" }}>Signs for everything</div>
            <div style={{ fontFamily: mono, fontSize: 16, color: C.muted, marginTop: 14, wordBreak: "break-all", lineHeight: 1.5 }}>{ADDR}</div>
          </Card>
        </div>
      </AbsoluteFill>
    </Fill>
  );
};

/** Characters that scramble and settle, for the derived key. */
const Scramble: React.FC<{ at: number; text: string; dur?: number; color?: string; size?: number }> = ({ at, text, dur = 40, color = C.bad, size = 30 }) => {
  const f = useCurrentFrame();
  const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const p = ramp(f, at, at + dur, soft);
  if (f < at) return null;
  const shown = text.split("").map((ch, i) => (i / text.length < p ? ch : A[Math.floor(random(`${i}-${Math.floor(f / 2)}`) * A.length)])).join("");
  return <span style={{ fontFamily: mono, fontSize: size, color, letterSpacing: "0.04em", wordBreak: "break-all" }}>{shown}</span>;
};

export const Problem: React.FC = () => {
  const f = useCurrentFrame();
  const cue = useCue("problem");
  const partB = cue("Meanwhile,") - 6;
  const aOut = interpolate(f, [partB - 10, partB + 2], [1, 0], clamp);
  const hand = cue("handing");
  const keyMove = interpolate(f, [hand - 4, hand + 22], [0, 1], { ...clamp, easing: expo });
  const stamp = pop(f, cue("treasury.") - 2);
  return (
    <Fill tone="dark" glow={[30, 20]}>
      {/* Part A: Ed25519 and the quantum computer */}
      <AbsoluteFill style={{ opacity: aOut }}>
        <In at={0} style={{ position: "absolute", left: 200, top: 110 }}>
          <Kicker>Every Stellar account</Kicker>
          <H size={140} style={{ marginTop: 16, fontFamily: mono, fontWeight: 500, letterSpacing: "-0.04em" }}>Ed25519</H>
        </In>
        <In at={cue("every")} style={{ position: "absolute", left: 200, top: 350, width: 1520 }}>
          <Card style={{ display: "flex", alignItems: "center", gap: 28 }}>
            <Stamp tone="plain">Public address</Stamp>
            <Mono size={26} color={C.paper}>{ADDR}</Mono>
          </Card>
        </In>
        <In at={cue("quantum") - 4} style={{ position: "absolute", left: 200, top: 520, width: 1520 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 26 }}>
            <Card accent={C.bad} style={{ width: 430 }}>
              <Kicker color={C.bad}>Quantum computer</Kicker>
              <div style={{ fontFamily: sans, fontSize: 30, fontWeight: 600, color: C.paper, marginTop: 10 }}>Shor's algorithm</div>
            </Card>
            <svg width={120} height={40}><path d="M0 20 H104 M92 8 L108 20 L92 32" stroke={C.bad} strokeWidth={3} fill="none" /></svg>
            <Card style={{ flex: 1 }}>
              <Kicker color={C.bad}>Secret key, derived</Kicker>
              <div style={{ marginTop: 10 }}><Scramble at={cue("work") - 2} text="SB7QX2LMW4KJ5YRT3NCZ6PDUAEVHG2FO7SIXQ4BLNM5WRK" size={26} /></div>
            </Card>
          </div>
        </In>
        <In at={cue("record") - 4} style={{ position: "absolute", left: 200, top: 760, width: 1520 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
            <Stamp tone="warn" size={22}>Record today</Stamp>
            <div style={{ flex: 1, height: 2, background: `repeating-linear-gradient(90deg, ${C.warn} 0 10px, transparent 10px 20px)`, transform: `scaleX(${ramp(f, cue("record"), cue("break"))})`, transformOrigin: "0 50%" }} />
            <Stamp tone="bad" size={22}>Break it later</Stamp>
          </div>
        </In>
      </AbsoluteFill>

      {/* Part B: agents need to pay */}
      {f >= partB - 4 && (
        <AbsoluteFill>
          <In at={partB} style={{ position: "absolute", left: 0, right: 0, top: 110, display: "flex", justifyContent: "center" }}>
            <Kicker>Meanwhile, the team wants agents</Kicker>
          </In>
          <In at={partB + 6} style={{ position: "absolute", left: 230, top: 330, width: 520 }}>
            <Card>
              <Kicker>Treasury</Kicker>
              <div style={{ fontFamily: sans, fontSize: 40, fontWeight: 600, color: C.paper, marginTop: 10 }}>The fund's accounts</div>
              <div style={{ height: 110 }} />
            </Card>
          </In>
          <In at={cue("agents") - 4} style={{ position: "absolute", left: 1170, top: 330, width: 520 }}>
            <Card>
              <Kicker>AI agent</Kicker>
              <div style={{ fontFamily: sans, fontSize: 40, fontWeight: 600, color: C.paper, marginTop: 10 }}>Billing bot</div>
              <div style={{ display: "flex", gap: 12, marginTop: 26 }}>
                <In at={cue("invoices")}><Stamp tone="plain">Invoices</Stamp></In>
                <In at={cue("APIs.")}><Stamp tone="plain">Paid APIs</Stamp></In>
              </div>
            </Card>
          </In>
          {/* the key travels from treasury to bot */}
          <div style={{ position: "absolute", left: 300 + keyMove * 940, top: 600 - Math.sin(keyMove * Math.PI) * 140, opacity: ramp(f, hand - 10, hand), zIndex: 4 }}>
            <div style={{ padding: "12px 18px", background: C.warn, color: C.night, fontFamily: mono, fontWeight: 500, fontSize: 22, letterSpacing: "0.1em", borderRadius: 2, boxShadow: "0 20px 40px rgba(0,0,0,0.5)" }}>ROOT KEY</div>
          </div>
          <div style={{ position: "absolute", left: 0, right: 0, top: 720, display: "flex", justifyContent: "center" }}>
            <div style={{
              padding: "16px 34px", border: `4px solid ${C.bad}`, color: C.bad, fontFamily: mono, fontWeight: 500, fontSize: 40, letterSpacing: "0.14em",
              transform: `rotate(-4deg) scale(${1.6 - 0.6 * Math.min(1, stamp)})`, opacity: Math.min(1, stamp), background: "rgba(255,92,92,0.06)",
            }}>ONE KEY · NO LIMITS</div>
          </div>
        </AbsoluteFill>
      )}
    </Fill>
  );
};

export const Turn: React.FC = () => {
  const f = useCurrentFrame();
  const cue = useCue("turn");
  const markP = ramp(f, 0, 30, soft);
  const scale = interpolate(f, [0, 40], [1.2, 1], { ...clamp, easing: expo });
  const up = interpolate(f, [cue("The") - 12, cue("The") + 10], [0, -120], { ...clamp, easing: soft });
  return (
    <Fill tone="brand">
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
        <div style={{ transform: `translateY(${up}px) scale(${scale})` }}>
          <Lockup size={150} p={markP} onAcc color={C.onAcc} />
        </div>
        <div style={{ position: "absolute", top: 610, width: 1600, textAlign: "center", fontFamily: sans, fontWeight: 600, fontSize: 80, lineHeight: 1.08, letterSpacing: "-0.045em", color: C.onAcc }}>
          <Words text="The post-quantum smart treasury" at={cue("The")} every={4} accent={{ "post-quantum": C.onAcc }} />
          <br />
          <Words text="for Stellar." at={cue("for")} every={4} />
        </div>
        <In at={cue("Stellar.") + 6} style={{ position: "absolute", bottom: 90 }}>
          <StellarLogo h={34} dark />
        </In>
      </AbsoluteFill>
    </Fill>
  );
};
