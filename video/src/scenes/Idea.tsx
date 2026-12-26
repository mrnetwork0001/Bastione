import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { C, mono, sans } from "../theme";
import { Count } from "../ui/Count";
import { clamp, ramp, soft } from "../ui/motion";
import { Card, Em, Fill, H, In, Kicker, Lockup, Mono, StellarLogo, useCue } from "./common";

export const Why: React.FC = () => {
  const f = useCurrentFrame();
  const cue = useCue("why");
  const growAt = cue("grew") - 4;
  const protoAt = cue("Protocol") - 8;
  const up = interpolate(f, [cue("Tokenized") - 10, cue("Tokenized") + 12], [0, 1], { ...clamp, easing: soft });
  const statsOut = interpolate(f, [protoAt - 8, protoAt + 4], [1, 0], clamp);
  const bar = (at: number, to: number) => ramp(f, at, at + 34) * to;
  const lockAt = cue("Bastione") - 6;
  return (
    <Fill tone="dark" glow={[50, 20]}>
      <div style={{ position: "absolute", left: 0, right: 0, top: interpolate(up, [0, 1], [430, 90]), display: "flex", flexDirection: "column", alignItems: "center" }}>
        <In at={0}><Kicker style={{ justifyContent: "center" }}>Why Stellar</Kicker></In>
        <In at={2} style={{ marginTop: 26, transform: `scale(${interpolate(up, [0, 1], [1.5, 1])})` }}><StellarLogo h={64} /></In>
      </div>

      {/* the asset base */}
      <AbsoluteFill style={{ opacity: statsOut }}>
        <In at={growAt} style={{ position: "absolute", left: 260, top: 330, width: 1400 }}>
          <Kicker color={C.muted}>Tokenized funds and treasuries on Stellar, during 2026</Kicker>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 70, marginTop: 40, height: 400 }}>
            <div style={{ width: 300 }}>
              <div style={{ fontFamily: sans, fontWeight: 600, fontSize: 64, color: C.secondary, letterSpacing: "-0.04em" }}>$<Count to={785} at={growAt} dur={30} />M</div>
              <div style={{ height: bar(growAt, 50), background: C.ruleStrong, marginTop: 16 }} />
              <Mono size={18} color={C.muted} style={{ display: "block", marginTop: 12 }}>THEN</Mono>
            </div>
            <svg width={160} height={60} style={{ marginBottom: 80 }}><path d="M0 30 H140 M126 16 L144 30 L126 44" stroke={C.acc} strokeWidth={3} fill="none" opacity={ramp(f, cue("more") - 6, cue("more") + 6)} /></svg>
            <div style={{ width: 420, opacity: ramp(f, cue("more") - 6, cue("more") + 6) }}>
              <div style={{ fontFamily: sans, fontWeight: 600, fontSize: 120, color: C.acc, letterSpacing: "-0.05em", lineHeight: 1 }}>$<Count to={5} at={cue("five") - 4} dur={26} />B+</div>
              <div style={{ height: bar(cue("five") - 4, 300), background: C.acc, marginTop: 16 }} />
              <Mono size={18} color={C.muted} style={{ display: "block", marginTop: 12 }}>NOW</Mono>
            </div>
          </div>
          <Mono size={17} color="rgba(155,161,169,0.7)" style={{ display: "block", marginTop: 28 }}>Source: Stellar Hacks: Full Orbit brief, Stellar Development Foundation, 2026</Mono>
        </In>
      </AbsoluteFill>

      {/* Protocol 30 */}
      {f >= protoAt - 4 && (
        <div style={{ position: "absolute", left: 0, right: 0, top: 340, display: "flex", justifyContent: "center", gap: 34 }}>
          <In at={protoAt} out={lockAt - 4}>
            <Card accent={C.acc} style={{ width: 620, height: 330 }}>
              <Kicker>Protocol 30</Kicker>
              <H size={60} style={{ marginTop: 20 }}>Native <Em>ML-DSA</Em> checks</H>
              <div style={{ marginTop: 26, padding: "14px 18px", background: C.night, boxShadow: `inset 0 0 0 1px ${C.rule}` }}>
                <Mono size={24} color={C.acc}>ml_dsa_65_verify</Mono><Mono size={20} color={C.muted}>  host function</Mono>
              </div>
            </Card>
          </In>
          <In at={cue("NIST.") - 10} out={lockAt - 4}>
            <Card style={{ width: 620, height: 330 }}>
              <Kicker color={C.secondary}>Post-quantum standard</Kicker>
              <H size={60} style={{ marginTop: 20 }}>NIST FIPS 204</H>
              <div style={{ fontFamily: sans, fontSize: 26, color: C.muted, marginTop: 22, lineHeight: 1.4 }}>Lattice signatures that a quantum computer is not known to break.</div>
            </Card>
          </In>
        </div>
      )}
      {f >= lockAt - 2 && (
        <In at={lockAt} style={{ position: "absolute", left: 0, right: 0, top: 470, display: "flex", flexDirection: "column", alignItems: "center", gap: 30 }}>
          <Lockup size={110} />
          <div style={{ fontFamily: mono, fontSize: 24, color: C.muted, letterSpacing: "0.12em" }}>PUTS THEM TO WORK</div>
        </In>
      )}
    </Fill>
  );
};
