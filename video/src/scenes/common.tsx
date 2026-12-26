import React from "react";
import { AbsoluteFill, Img, interpolate, staticFile, useCurrentFrame } from "remotion";
import { scene, wordAt } from "../timing";
import { C, mono, sans, serif, type Tone } from "../theme";
import { clamp, expo, pop, ramp, soft } from "../ui/motion";

/** Scene-local frame of a spoken word (first match, or the nth). */
export const useCue = (id: string) => {
  const from = scene(id).from;
  return (word: string, n = 0) => wordAt(id, word, n) - from;
};

/**
 * Bastione's surfaces. Dark: the app's night with the landing page's lattice of nodes and a faint
 * chartreuse glow. Light: paper. Brand: the chartreuse accent itself.
 */
export const Fill: React.FC<{ tone: Tone; children?: React.ReactNode; glow?: [number, number] }> = ({ tone, children, glow = [72, 22] }) => {
  const f = useCurrentFrame();
  const drift = Math.sin(f / 90) * 3;
  if (tone === "light") {
    return (
      <AbsoluteFill style={{ background: C.paper }}>
        <AbsoluteFill style={{ backgroundImage: "radial-gradient(rgba(15,17,20,0.10) 1.2px, transparent 1.2px)", backgroundSize: "56px 56px", opacity: 0.7 }} />
        <AbsoluteFill style={{ background: `radial-gradient(1000px 640px at ${glow[0] + drift}% ${glow[1]}%, rgba(212,242,74,0.28), transparent 65%)` }} />
        {children}
      </AbsoluteFill>
    );
  }
  if (tone === "brand") {
    return (
      <AbsoluteFill style={{ background: C.acc }}>
        <AbsoluteFill style={{ backgroundImage: "radial-gradient(rgba(22,27,4,0.16) 1.4px, transparent 1.4px)", backgroundSize: "56px 56px" }} />
        <AbsoluteFill style={{ background: `radial-gradient(900px 600px at ${50 + drift}% 45%, rgba(255,255,255,0.35), transparent 65%)` }} />
        {children}
      </AbsoluteFill>
    );
  }
  return (
    <AbsoluteFill style={{ background: C.night }}>
      <AbsoluteFill style={{ backgroundImage: "radial-gradient(rgba(236,237,238,0.11) 1.3px, transparent 1.3px)", backgroundSize: "56px 56px", maskImage: "radial-gradient(ellipse at 50% 45%, black 25%, transparent 80%)" }} />
      <AbsoluteFill style={{ background: `radial-gradient(1000px 680px at ${glow[0] + drift}% ${glow[1]}%, rgba(212,242,74,0.08), transparent 65%)` }} />
      {children}
    </AbsoluteFill>
  );
};

/** Small uppercase label with the app's square bullet. */
export const Kicker: React.FC<{ children: React.ReactNode; tone?: Tone; style?: React.CSSProperties; color?: string }> = ({ children, tone = "dark", style, color }) => (
  <div style={{ display: "flex", alignItems: "center", gap: 14, fontFamily: mono, fontSize: 19, fontWeight: 500, letterSpacing: "0.2em", textTransform: "uppercase", color: color ?? (tone === "dark" ? C.acc : tone === "brand" ? C.onAcc : "#4d5a12"), ...style }}>
    <span style={{ width: 8, height: 8, background: "currentColor" }} />
    {children}
  </div>
);

/** Fades and lifts its children in at `at` (scene-local), optionally out at `out`. */
export const In: React.FC<{ at: number; out?: number; y?: number; blur?: boolean; children: React.ReactNode; style?: React.CSSProperties }> = ({ at, out, y = 24, blur = true, children, style }) => {
  const f = useCurrentFrame();
  const p = ramp(f, at, at + 18);
  const o = out != null ? interpolate(f, [out, out + 12], [1, 0], clamp) : 1;
  return <div style={{ opacity: p * o, transform: `translateY(${(1 - p) * y}px)`, filter: blur && p < 1 ? `blur(${(1 - p) * 8}px)` : undefined, ...style }}>{children}</div>;
};

/** A panel in the app's style: square corners, a hairline border. */
export const Card: React.FC<{ children: React.ReactNode; style?: React.CSSProperties; light?: boolean; accent?: string }> = ({ children, style, light, accent }) => (
  <div style={{
    borderRadius: 3, padding: "26px 30px", position: "relative",
    background: light ? "#ffffff" : C.ink,
    boxShadow: light ? "0 0 0 1px rgba(15,17,20,0.10), 0 24px 60px rgba(15,17,20,0.10)" : `0 0 0 1px ${C.ruleStrong}, 0 30px 70px rgba(0,0,0,0.45)`,
    ...(accent ? { borderTop: `3px solid ${accent}` } : {}),
    ...style,
  }}>{children}</div>
);

/** A status stamp like the app's: ok (chartreuse), warn, bad. */
export const Stamp: React.FC<{ children: React.ReactNode; tone?: "ok" | "warn" | "bad" | "plain"; size?: number; style?: React.CSSProperties }> = ({ children, tone = "ok", size = 20, style }) => {
  const col = { ok: C.acc, warn: C.warn, bad: C.bad, plain: C.secondary }[tone];
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 10, padding: "7px 14px", borderRadius: 2, fontFamily: mono, fontSize: size, fontWeight: 500, letterSpacing: "0.08em", textTransform: "uppercase", color: col, boxShadow: `inset 0 0 0 1.5px ${col}, 0 18px 40px rgba(0,0,0,0.45)`, background: `linear-gradient(${col}1f, ${col}1f), ${C.ink}`, whiteSpace: "nowrap", ...style }}>
      <span style={{ width: size * 0.4, height: size * 0.4, background: col }} />
      {children}
    </span>
  );
};

/** The app's live dot. */
export const LiveDot: React.FC<{ color?: string }> = ({ color = C.acc }) => {
  const f = useCurrentFrame();
  const r = (f % 45) / 45;
  return (
    <span style={{ position: "relative", display: "inline-block", width: 11, height: 11 }}>
      <span style={{ position: "absolute", inset: 0, background: color }} />
      <span style={{ position: "absolute", inset: -8 * r, border: `2px solid ${color}`, opacity: 1 - r }} />
    </span>
  );
};

/**
 * Bastione's mark (apps/web/public/favicon.svg): a ring of short chartreuse ticks round a dark core,
 * with a handle. `p` 0 -> 1 draws the ring tick by tick, then the handle.
 */
export const Mark: React.FC<{ size: number; p?: number; tile?: boolean; spin?: number; onAcc?: boolean }> = ({ size, p = 1, tile = true, spin = 0, onAcc }) => {
  const circ = 2 * Math.PI * 20.5;
  const ring = Math.min(1, p / 0.8);
  const handle = Math.max(0, Math.min(1, (p - 0.75) / 0.25));
  const ink = onAcc ? C.onAcc : C.acc;
  const core = onAcc ? C.acc : C.night;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64">
      {tile && <rect width="64" height="64" rx="4" fill={core} />}
      <g opacity={handle}>
        <rect x="41.7" y="35.2" width="6.5" height={26 * handle} fill={ink} transform="rotate(-42 44.95 48.2)" />
      </g>
      <circle cx="32" cy="32" r="13.4" fill={core} />
      <g transform={`rotate(${spin} 32 32)`}>
        <circle cx="32" cy="32" r="20.5" fill="none" stroke={ink} strokeWidth="13" strokeDasharray="2.5045 2.4495" transform="rotate(-90 32 32)" />
        <circle cx="32" cy="32" r="20.5" fill="none" stroke={core} strokeWidth="14" strokeDasharray={`${circ * (1 - ring)} ${circ}`} strokeDashoffset={-circ * ring} transform="rotate(-90 32 32)" />
      </g>
    </svg>
  );
};

/** Mark + wordmark. */
export const Lockup: React.FC<{ size?: number; p?: number; color?: string; onAcc?: boolean }> = ({ size = 120, p = 1, color = C.paper, onAcc }) => (
  <div style={{ display: "flex", alignItems: "center", gap: size * 0.26 }}>
    <Mark size={size} p={p} tile={!onAcc} onAcc={onAcc} />
    <span style={{ fontFamily: sans, fontWeight: 600, fontSize: size * 0.8, color, letterSpacing: "-0.045em" }}>Bastione</span>
  </div>
);

/** A real logo from public/logos. */
export const Logo: React.FC<{ src: string; h: number; style?: React.CSSProperties }> = ({ src, h, style }) => (
  <Img src={staticFile(src)} style={{ height: h, width: "auto", display: "block", ...style }} />
);

/** Stellar's mark (Simple Icons, from Stellar's brand assets) with the name set beside it. */
export const StellarLogo: React.FC<{ h: number; dark?: boolean; style?: React.CSSProperties }> = ({ h, dark, style }) => (
  <div style={{ display: "flex", alignItems: "center", gap: h * 0.32, ...style }}>
    <Logo src={dark ? "logos/stellar-black.svg" : "logos/stellar-white.svg"} h={h} />
    <span style={{ fontFamily: sans, fontWeight: 600, fontSize: h * 0.82, letterSpacing: "-0.03em", color: dark ? C.ink : C.paper }}>Stellar</span>
  </div>
);

export const H: React.FC<{ children: React.ReactNode; size?: number; color?: string; style?: React.CSSProperties }> = ({ children, size = 92, color = C.paper, style }) => (
  <div style={{ fontFamily: sans, fontWeight: 600, fontSize: size, lineHeight: 1.02, letterSpacing: "-0.045em", color, ...style }}>{children}</div>
);
export const Em: React.FC<{ children: React.ReactNode; color?: string }> = ({ children, color = C.acc }) => (
  <span style={{ fontFamily: serif, fontStyle: "italic", fontWeight: 400, letterSpacing: "-0.01em", color }}>{children}</span>
);
export const Body: React.FC<{ children: React.ReactNode; size?: number; color?: string; style?: React.CSSProperties }> = ({ children, size = 28, color = C.muted, style }) => (
  <div style={{ fontFamily: sans, fontSize: size, lineHeight: 1.45, color, ...style }}>{children}</div>
);
export const Mono: React.FC<{ children: React.ReactNode; size?: number; color?: string; style?: React.CSSProperties }> = ({ children, size = 22, color = C.secondary, style }) => (
  <span style={{ fontFamily: mono, fontSize: size, color, ...style }}>{children}</span>
);

/** A floating note over the footage, like the app's feed entries. */
export const Float: React.FC<{ at: number; out?: number; x: number; y: number; children: React.ReactNode; w?: number; tone?: "ok" | "bad" | "warn" | "plain" }> = ({ at, out, x, y, children, w, tone = "plain" }) => {
  const f = useCurrentFrame();
  const p = Math.min(1, pop(f, at));
  const o = out != null ? interpolate(f, [out, out + 10], [1, 0], clamp) : 1;
  const edge = { ok: C.acc, bad: C.bad, warn: C.warn, plain: C.ruleStrong }[tone];
  return (
    <div style={{
      position: "absolute", left: x, top: y, width: w, opacity: p * o, transform: `translateY(${(1 - p) * 24}px) scale(${0.94 + 0.06 * p})`,
      background: "rgba(15,17,20,0.96)", color: C.paper, borderRadius: 3, padding: "18px 24px", borderLeft: `4px solid ${edge}`,
      boxShadow: `0 0 0 1px ${C.ruleStrong}, 0 30px 70px rgba(0,0,0,0.55)`, fontFamily: sans, zIndex: 5,
    }}>{children}</div>
  );
};

/** Title block at the top-left of a demo scene. */
export const Head: React.FC<{ kicker: string; title: React.ReactNode; at?: number }> = ({ kicker, title, at = 0 }) => (
  <In at={at} style={{ position: "absolute", left: 90, top: 44 }}>
    <Kicker>{kicker}</Kicker>
    <div style={{ fontFamily: sans, fontSize: 44, fontWeight: 600, letterSpacing: "-0.035em", color: C.paper, marginTop: 8 }}>{title}</div>
  </In>
);

/** Square glyphs on the app's 3x3 lattice (icons.tsx sigils), drawn large. */
export const Sigil: React.FC<{ lit: number[]; size?: number; color?: string; dim?: string; at?: number }> = ({ lit, size = 90, color = C.acc, dim = "rgba(236,237,238,0.16)", at = 0 }) => {
  const f = useCurrentFrame();
  const g = size / 3;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      {Array.from({ length: 9 }, (_, i) => {
        const on = lit.includes(i);
        const p = on ? ramp(f, at + lit.indexOf(i) * 3, at + lit.indexOf(i) * 3 + 10) : 1;
        const s = g * 0.34;
        return <rect key={i} x={(i % 3) * g + g / 2 - s / 2} y={Math.floor(i / 3) * g + g / 2 - s / 2} width={s} height={s} fill={on ? color : dim} opacity={on ? 0.25 + 0.75 * p : 1} />;
      })}
    </svg>
  );
};

export { expo, soft, clamp, ramp, pop };
