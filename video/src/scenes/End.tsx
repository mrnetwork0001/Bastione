import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { C, mono, sans } from "../theme";
import { Count } from "../ui/Count";
import { Words } from "../ui/Words";
import { clamp, ramp, soft } from "../ui/motion";
import { Card, Em, Fill, H, In, Kicker, LiveDot, Lockup, Mono, StellarLogo, useCue } from "./common";

const Stat: React.FC<{ at: number; n: number; of?: number; label: string; sub: string }> = ({ at, n, of, label, sub }) => {
  const f = useCurrentFrame();
  const p = ramp(f, at, at + 18);
  return (
    <div style={{ opacity: p, transform: `translateY(${(1 - p) * 30}px)` }}>
      <Card style={{ height: 260, padding: "30px 32px" }}>
        <div style={{ fontFamily: sans, fontWeight: 600, fontSize: 104, color: C.paper, letterSpacing: "-0.05em", lineHeight: 1 }}>
          <Count to={n} at={at} dur={26} />{of != null && <span style={{ color: C.acc }}> / {of}</span>}
        </div>
        <div style={{ fontFamily: sans, fontSize: 28, fontWeight: 600, color: C.paper, marginTop: 20 }}>{label}</div>
        <div style={{ fontFamily: mono, fontSize: 17, color: C.muted, marginTop: 8, letterSpacing: "0.03em" }}>{sub}</div>
      </Card>
    </div>
  );
};

export const Proof: React.FC = () => {
  const f = useCurrentFrame();
  const cue = useCue("proof");
  return (
    <Fill tone="dark" glow={[50, 30]}>
      <In at={0} style={{ position: "absolute", left: 140, top: 90 }}>
        <Kicker>Live, and checkable</Kicker>
        <H size={64} style={{ marginTop: 14 }}>Every claim has a transaction behind it.</H>
      </In>
      <div style={{ position: "absolute", left: 140, right: 140, top: 300, display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 26 }}>
        <Stat at={cue("Five") - 4} n={5} label="Soroban contracts" sub="DEPLOYED ON STELLAR TESTNET" />
        <Stat at={cue("Twenty-four") - 4} n={24} of={24} label="End-to-end transactions" sub="PNPM DEMO:E2E · ALL SUCCEEDED" />
        <Stat at={cue("Fifteen") - 4} n={15} of={15} label="Refusals as designed" sub="LIMITS, LOCKS, FREEZES" />
      </div>
      <div style={{ position: "absolute", left: 140, right: 140, top: 610, display: "grid", gridTemplateColumns: "2fr 1fr", gap: 26 }}>
        <In at={cue("checker") - 6}>
          <Card accent={C.acc} style={{ height: 210 }}>
            <Kicker>Check it yourself, no keys</Kicker>
            <div style={{ marginTop: 22, padding: "16px 20px", background: C.night, boxShadow: `inset 0 0 0 1px ${C.rule}`, fontFamily: mono, fontSize: 30, color: C.paper }}>
              <span style={{ color: C.muted }}>$ </span>pnpm verify:testnet <span style={{ color: C.acc, opacity: ramp(f, cue("keys.") - 4, cue("keys.") + 8) }}>  38 passed, 0 failed</span>
            </div>
          </Card>
        </In>
        <In at={cue("Nine") - 6}>
          <Card style={{ height: 210 }}>
            <Kicker color={C.secondary}>Outside testers</Kicker>
            <div style={{ fontFamily: sans, fontWeight: 600, fontSize: 84, color: C.paper, letterSpacing: "-0.05em", marginTop: 12, lineHeight: 1 }}><Count to={9} at={cue("Nine") - 4} dur={18} /></div>
            <div style={{ fontFamily: mono, fontSize: 17, color: C.muted, marginTop: 10 }}>SO FAR · QUOTED IN THE README</div>
          </Card>
        </In>
      </div>
    </Fill>
  );
};

const Plan: React.FC<{ at: number; name: string; price: string; per?: string; who: string; hot?: boolean }> = ({ at, name, price, per, who, hot }) => {
  const f = useCurrentFrame();
  const p = ramp(f, at, at + 18);
  return (
    <div style={{ opacity: p, transform: `translateY(${(1 - p) * 30}px)` }}>
      <Card light style={{ height: 300, padding: "30px 32px", boxShadow: hot ? `0 0 0 2px ${C.ink}, 0 24px 60px rgba(15,17,20,0.14)` : undefined }}>
        <Kicker tone="light" color={hot ? "#4d5a12" : "#6b7178"}>{name}</Kicker>
        <div style={{ fontFamily: sans, fontWeight: 600, fontSize: 80, color: C.ink, letterSpacing: "-0.05em", marginTop: 22, lineHeight: 1 }}>{price}<span style={{ fontSize: 28, color: "#6b7178", letterSpacing: "-0.01em" }}>{per}</span></div>
        <div style={{ fontFamily: sans, fontSize: 24, color: "#4a5058", marginTop: 22, lineHeight: 1.4 }}>{who}</div>
      </Card>
    </div>
  );
};

export const Money: React.FC = () => {
  const f = useCurrentFrame();
  const cue = useCue("money");
  return (
    <Fill tone="light" glow={[80, 15]}>
      <In at={0} style={{ position: "absolute", left: 140, top: 90 }}>
        <Kicker tone="light">Business model · proposed pricing</Kicker>
        <H size={64} color={C.ink} style={{ marginTop: 14 }}>
          <span style={{ background: `linear-gradient(transparent 62%, ${C.acc} 62%)`, backgroundSize: `${ramp(f, cue("never"), cue("guard.")) * 100}% 100%`, backgroundRepeat: "no-repeat" }}>0% of the money it guards.</span>
        </H>
        <div style={{ fontFamily: sans, fontSize: 28, color: "#4a5058", marginTop: 14 }}>Open-source contracts. Teams pay for the hosted console.</div>
      </In>
      <div style={{ position: "absolute", left: 140, right: 140, top: 420, display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 26 }}>
        <Plan at={cue("open") - 4} name="Self-hosted" price="Free" who="The contracts, the app and the scripts from the repo." />
        <Plan at={cue("four") - 6} name="Team" price="$499" per=" /month" who="Hosted console for up to 10 vaults, alerts, exports." hot />
        <Plan at={cue("month.") - 4} name="Institution" price="$2,500+" per=" /month" who="Fleets, governed upgrades run for you, HSM custody." />
      </div>
    </Fill>
  );
};

export const Close: React.FC = () => {
  const f = useCurrentFrame();
  const cue = useCue("close");
  const markP = ramp(f, 0, 30, soft);
  const up = interpolate(f, [cue("Retire") - 12, cue("Retire") + 10], [0, -130], { ...clamp, easing: soft });
  const tail = cue("Try") - 4;
  return (
    <Fill tone="dark" glow={[50, 40]}>
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
        <div style={{ transform: `translateY(${up}px)` }}><Lockup size={130} p={markP} /></div>
        <div style={{ position: "absolute", top: 560, width: 1600, textAlign: "center", fontFamily: sans, fontWeight: 600, fontSize: 76, lineHeight: 1.1, letterSpacing: "-0.045em", color: C.paper }}>
          <Words text="Retire the key that quantum breaks." at={cue("Retire")} every={4} accent={{ quantum: C.acc }} />
        </div>
        <div style={{ position: "absolute", top: 740, display: "flex", flexDirection: "column", alignItems: "center", gap: 30, opacity: ramp(f, tail, tail + 16) }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "14px 28px", background: C.ink, boxShadow: `inset 0 0 0 1px ${C.acc}` }}>
            <LiveDot />
            <span style={{ fontFamily: mono, fontSize: 34, color: C.paper }}>bastione.vercel.app</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 22 }}>
            <span style={{ fontFamily: sans, fontSize: 22, color: C.muted }}>Built on</span>
            <StellarLogo h={34} />
            <span style={{ width: 1, height: 30, background: C.ruleStrong }} />
            <span style={{ fontFamily: sans, fontWeight: 600, fontSize: 26, color: C.paper }}>Soroban</span>
            <span style={{ width: 1, height: 30, background: C.ruleStrong }} />
            <Mono size={20} color={C.muted}>Stellar Hacks: Full Orbit</Mono>
          </div>
        </div>
      </AbsoluteFill>
    </Fill>
  );
};

export const PosterArt: React.FC = () => (
  <Fill tone="dark" glow={[50, 40]}>
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
      <div style={{ transform: "translateY(-120px)" }}><Lockup size={140} /></div>
      <div style={{ position: "absolute", top: 580, textAlign: "center", fontFamily: sans, fontSize: 76, fontWeight: 600, color: C.paper, letterSpacing: "-0.045em", lineHeight: 1.1 }}>
        The <Em>post-quantum</Em> smart treasury<br />for Stellar.
      </div>
      <div style={{ position: "absolute", top: 860 }}><StellarLogo h={38} /></div>
    </AbsoluteFill>
  </Fill>
);
