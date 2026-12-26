import { loadFont as loadSans } from "@remotion/google-fonts/Geist";
import { loadFont as loadMono } from "@remotion/google-fonts/GeistMono";
import { loadFont as loadSerif } from "@remotion/google-fonts/InstrumentSerif";

/** Bastione's families (apps/web/src/index.css): Geist, Geist Mono, Instrument Serif for accents. */
export const sans = loadSans("normal", { weights: ["400", "500", "600", "700"], subsets: ["latin"] }).fontFamily;
export const display = sans;
export const mono = loadMono("normal", { weights: ["400", "500"], subsets: ["latin"] }).fontFamily;
export const serif = loadSerif("italic", { weights: ["400"], subsets: ["latin"] }).fontFamily;

/** Bastione's tokens (index.css): night, ink, paper, the chartreuse accent, warn and bad. */
export const C = {
  night: "#0a0b0d", ink: "#0f1114", panel: "#121418", paper: "#ecedee", paperDim: "#d9dbdd",
  acc: "#d4f24a", accSoft: "rgba(212,242,74,0.12)", onAcc: "#161b04",
  muted: "#9ba1a9", secondary: "#c3c7cc", rule: "rgba(236,237,238,0.08)", ruleStrong: "rgba(236,237,238,0.16)",
  warn: "#ff9a4a", bad: "#ff5c5c", ok: "#d4f24a",
  // names the shared ui/ helpers use
  bg: "#0a0b0d", deep: "#0a0b0d", a: "#d4f24a", faint: "rgba(236,237,238,0.4)",
  sand50: "#ecedee", sand100: "#e2e4e6", sand200: "#cfd2d5", sand300: "#b9bdc1",
};

export type Tone = "dark" | "light" | "brand";
export const TONE: Record<Tone, { bg: string; ink: string; muted: string; line: string; pill: string }> = {
  dark: { bg: C.night, ink: C.paper, muted: "rgba(236,237,238,0.6)", line: "rgba(236,237,238,0.14)", pill: "rgba(10,11,13,0.82)" },
  light: { bg: C.paper, ink: C.ink, muted: "rgba(15,17,20,0.6)", line: "rgba(15,17,20,0.12)", pill: "rgba(236,237,238,0.92)" },
  brand: { bg: C.acc, ink: C.onAcc, muted: "rgba(22,27,4,0.7)", line: "rgba(22,27,4,0.2)", pill: "rgba(212,242,74,0.9)" },
};
export const SCENE_TONE: Record<string, Tone> = {
  open: "dark", problem: "dark", turn: "brand", why: "dark", deploy: "dark", agent: "dark", paid: "dark", signers: "dark",
  lock: "dark", recover: "dark", fleet: "dark", proof: "dark", money: "light", close: "dark",
};
