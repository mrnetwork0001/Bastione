import React from "react";
import { AbsoluteFill, Img, staticFile } from "remotion";
import { C, mono, sans, serif } from "./theme";
import { Mark, StellarLogo } from "./scenes/common";

/** YouTube thumbnail: a real still of the live app's Quantum Lock step, three words of headline. */
export const YouTubeThumb: React.FC = () => (
  <AbsoluteFill style={{ background: C.night, overflow: "hidden" }}>
    <AbsoluteFill style={{ backgroundImage: "radial-gradient(rgba(236,237,238,0.13) 1.6px, transparent 1.6px)", backgroundSize: "60px 60px", maskImage: "radial-gradient(ellipse at 30% 50%, black 20%, transparent 75%)" }} />
    <AbsoluteFill style={{ background: "radial-gradient(900px 700px at 78% 50%, rgba(212,242,74,0.22), transparent 65%)" }} />

    {/* the real app, cropped to the Quantum Lock card */}
    <div style={{ position: "absolute", left: 1040, top: 170, width: 1100, height: 720, transform: "perspective(2200px) rotateY(-14deg) rotateX(4deg)", transformOrigin: "0 50%" }}>
      <div style={{ position: "absolute", inset: 0, overflow: "hidden", borderRadius: 6, boxShadow: `0 0 0 2px ${C.acc}, 0 60px 140px rgba(0,0,0,0.8), 0 0 160px rgba(212,242,74,0.25)` }}>
        <Img src={staticFile("stills/lock.png")} style={{ position: "absolute", width: 2050, left: -360, top: -230 }} />
      </div>
      {/* the stamp, as the app shows it, enlarged */}
      <div style={{ position: "absolute", left: -110, top: 470, transform: "rotate(-7deg)", padding: "18px 30px", background: C.night, boxShadow: `inset 0 0 0 5px ${C.acc}, 0 30px 70px rgba(0,0,0,0.7)`, display: "flex", alignItems: "center", gap: 18 }}>
        <span style={{ width: 26, height: 26, background: C.acc }} />
        <span style={{ fontFamily: mono, fontWeight: 500, fontSize: 58, letterSpacing: "0.12em", color: C.acc }}>QUANTUM LOCKED</span>
      </div>
      <div style={{ position: "absolute", left: 300, top: -50, transform: "rotate(4deg)", padding: "12px 22px", background: C.night, boxShadow: `inset 0 0 0 4px ${C.bad}, 0 24px 50px rgba(0,0,0,0.7)` }}>
        <span style={{ fontFamily: mono, fontWeight: 500, fontSize: 38, letterSpacing: "0.08em", color: C.bad }}>Ed25519 REFUSED</span>
      </div>
    </div>

    {/* headline */}
    <div style={{ position: "absolute", left: 100, top: 110 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 22 }}>
        <Mark size={92} />
        <span style={{ fontFamily: sans, fontWeight: 600, fontSize: 74, color: C.paper, letterSpacing: "-0.045em" }}>Bastione</span>
      </div>
      <div style={{ marginTop: 70, fontFamily: sans, fontWeight: 700, fontSize: 178, lineHeight: 0.9, letterSpacing: "-0.06em", color: C.paper }}>
        <span style={{ fontFamily: serif, fontStyle: "italic", fontWeight: 400, color: C.acc, letterSpacing: "-0.03em", fontSize: 190 }}>Post-quantum</span>
        <br />treasury
      </div>
      <div style={{ marginTop: 64, display: "flex", alignItems: "center", gap: 26 }}>
        <span style={{ fontFamily: sans, fontWeight: 600, fontSize: 44, color: C.muted, letterSpacing: "-0.02em" }}>on</span>
        <StellarLogo h={66} />
      </div>
    </div>
    <div style={{ position: "absolute", left: 100, bottom: 70, display: "flex", alignItems: "center", gap: 14, padding: "12px 22px", boxShadow: `inset 0 0 0 2px ${C.acc}`, background: C.ink }}>
      <span style={{ width: 14, height: 14, background: C.acc }} />
      <span style={{ fontFamily: mono, fontSize: 30, letterSpacing: "0.14em", color: C.acc }}>LIVE DEMO · TESTNET</span>
    </div>
  </AbsoluteFill>
);
