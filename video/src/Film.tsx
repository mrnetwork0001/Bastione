import React from "react";
import { AbsoluteFill, Audio, Freeze, Sequence, interpolate, staticFile, useCurrentFrame } from "remotion";
import { T, scene, wordAt } from "./timing";
import { C } from "./theme";
import { Captions } from "./ui/Captions";
import { Grain } from "./ui/Grain";
import { clamp } from "./ui/motion";
import { Open, Problem, Turn } from "./scenes/Story";
import { Why } from "./scenes/Idea";
import { Deploy, Agent, Paid, Signers, Lock, Recover, Fleet } from "./scenes/Demo";
import { Proof, Money, Close } from "./scenes/End";

const SCENES: Record<string, React.FC> = {
  open: Open, problem: Problem, turn: Turn, why: Why, deploy: Deploy, agent: Agent, paid: Paid, signers: Signers,
  lock: Lock, recover: Recover, fleet: Fleet, proof: Proof, money: Money, close: Close,
};
const OVERLAP = 10;

const SceneIn: React.FC<{ S: React.FC; first: boolean }> = ({ S, first }) => {
  const f = useCurrentFrame();
  if (first) return <S />;
  const p = interpolate(f, [0, OVERLAP], [0, 1], { ...clamp, easing: (t) => 1 - Math.pow(1 - t, 3) });
  const body = f < OVERLAP ? <Freeze frame={0}><S /></Freeze> : <Sequence from={OVERLAP} layout="none"><S /></Sequence>;
  return <AbsoluteFill style={{ opacity: p, transform: `scale(${1.03 - 0.03 * p})`, filter: p < 1 ? `blur(${(1 - p) * 10}px)` : undefined }}>{body}</AbsoluteFill>;
};

const LINES = T.scenes.flatMap((s) => s.lines.map((l) => [l.startFrame, l.words[l.words.length - 1].end] as const));
const DUCK: number[] = (() => {
  const v = new Array<number>(T.totalFrames + 1).fill(0);
  for (let f = 0; f <= T.totalFrames; f++) {
    let d = 0;
    for (const [a, b] of LINES) d = Math.max(d, interpolate(f, [a - 10, a, b, b + 14], [0, 1, 1, 0], clamp));
    v[f] = d;
  }
  return v;
})();
const musicVolume = (f: number) => {
  const end = T.totalFrames;
  // music is mastered at about -12.7 LUFS, the voice at -16: about -38 LUFS under speech, -28 in the pauses
  return (0.17 - 0.115 * DUCK[Math.min(end, Math.max(0, f))]) * interpolate(f, [0, 12], [0, 1], clamp) * interpolate(f, [end - 50, end], [1, 0], clamp);
};

interface Fx { file: string; at: number; vol: number; dur?: number }
function effects(): Fx[] {
  const sc = (id: string) => scene(id).from;
  const w = (id: string, word: string, n = 0) => wordAt(id, word, n);
  const whoosh = (id: string) => ({ file: "whoosh", at: sc(id) - 8, vol: 0.26 });
  const fx: Fx[] = [
    { file: "pop", at: w("open", "Elena.") - 2, vol: 0.3 },
    ...[0, 8, 16].map((d) => ({ file: "pop", at: w("open", "Millions") + d, vol: 0.22 })),
    { file: "scan", at: w("open", "every") + 2, vol: 0.16 },
    { file: "stamp", at: w("open", "single") - 2, vol: 0.4 },
    whoosh("problem"),
    { file: "pop", at: w("problem", "every") - 2, vol: 0.26 },
    
    { file: "scan", at: w("problem", "work"), vol: 0.2 },
    { file: "tick", at: w("problem", "record") - 2, vol: 0.3 },
    { file: "tick", at: w("problem", "break") - 2, vol: 0.3 },
    { file: "whoosh", at: w("problem", "Meanwhile,") - 10, vol: 0.22 },
    { file: "pop", at: w("problem", "agents") - 4, vol: 0.26 },
    { file: "swoosh_up", at: w("problem", "handing") - 4, vol: 0.26 },
    { file: "stamp", at: w("problem", "treasury.") - 1, vol: 0.55 },
    { file: "riser", at: sc("turn") - 80, vol: 0.32 },
    { file: "impact", at: sc("turn") + 2, vol: 0.5 },
    { file: "chime", at: w("turn", "Stellar.") + 2, vol: 0.24 },
    whoosh("why"),
    { file: "tick", at: w("why", "grew") - 2, vol: 0.28 },
    { file: "swoosh_up", at: w("why", "five") - 6, vol: 0.26 },
    { file: "pop", at: w("why", "Protocol") - 6, vol: 0.28 },
    { file: "pop", at: w("why", "NIST.") - 8, vol: 0.26 },
    { file: "chime", at: w("why", "Bastione") - 4, vol: 0.24 },
    { file: "swoosh_up", at: sc("deploy") - 8, vol: 0.26 },
    { file: "click", at: w("deploy", "No") - 6, vol: 0.35 },
    { file: "click", at: w("deploy", "Fund"), vol: 0.35 },
    { file: "click", at: w("deploy", "deploy") + 4, vol: 0.35 },
    { file: "chime", at: w("deploy", "real") + 2, vol: 0.28 },
    whoosh("agent"),
    { file: "click", at: w("agent", "budget.") - 4, vol: 0.35 },
    { file: "click", at: w("agent", "pays") - 2, vol: 0.35 },
    { file: "coin", at: w("agent", "twenty-five.") + 6, vol: 0.32 },
    { file: "click", at: w("agent", "tries"), vol: 0.35 },
    { file: "denied", at: w("agent", "refuses.") - 4, vol: 0.55 },
    { file: "lock", at: w("agent", "chain.") - 4, vol: 0.35 },
    whoosh("paid"),
    { file: "click", at: w("paid", "payment") - 4, vol: 0.35 },
    { file: "chime", at: w("paid", "transaction,"), vol: 0.24 },
    { file: "denied", at: w("paid", "refused.") - 2, vol: 0.5 },
    whoosh("signers"),
    { file: "click", at: w("signers", "Add"), vol: 0.35 },
    { file: "pop", at: w("signers", "root") + 10, vol: 0.28 },
    { file: "pop", at: w("signers", "two", 1) + 8, vol: 0.28 },
    { file: "pop", at: w("signers", "guardians.") + 8, vol: 0.28 },
    whoosh("lock"),
    { file: "click", at: w("lock", "Lock."), vol: 0.4 },
    { file: "lock", at: w("lock", "retires") + 4, vol: 0.5 },
    { file: "denied", at: w("lock", "refused.", 0) - 2, vol: 0.5 },
    { file: "denied", at: w("lock", "refused.", 1) - 2, vol: 0.5 },
    { file: "click", at: w("lock", "Two"), vol: 0.35 },
    { file: "chime", at: w("lock", "money"), vol: 0.32 },
    whoosh("recover"),
    { file: "lock", at: w("recover", "freezes") - 2, vol: 0.45 },
    { file: "denied", at: w("recover", "stops."), vol: 0.5 },
    { file: "click", at: w("recover", "install") - 4, vol: 0.35 },
    { file: "chime", at: w("recover", "freeze.") + 8, vol: 0.3 },
    whoosh("fleet"),
    { file: "scan", at: w("fleet", "upgrades") + 4, vol: 0.2 },
    ...[0, 9, 18, 27, 36].map((d) => ({ file: "tick", at: w("fleet", "governed") - 6 + d, vol: 0.22 })),
    whoosh("proof"),
    ...["Five", "Twenty-four", "Fifteen"].map((x) => ({ file: "pop", at: w("proof", x) - 4, vol: 0.3 })),
    { file: "typing", at: w("proof", "checker") - 4, vol: 0.12, dur: 30 },
    { file: "chime", at: w("proof", "keys.") - 4, vol: 0.26 },
    { file: "pop", at: w("proof", "Nine") - 4, vol: 0.28 },
    whoosh("money"),
    ...["open", "four", "month."].map((x) => ({ file: "pop", at: w("money", x) - 4, vol: 0.3 })),
    whoosh("close"),
    { file: "impact", at: sc("close") + 4, vol: 0.4 },
    { file: "chime", at: w("close", "breaks.") + 10, vol: 0.3 },
  ];
  return fx.filter((x) => x.at >= 0 && x.at < T.totalFrames);
}

export const Film: React.FC = () => {
  const hideCaptions = (f: number) => {
    const s = T.scenes.find((x) => f >= x.from && f < x.from + x.durationInFrames);
    return !s || ["turn", "close"].includes(s.id);
  };
  return (
    <AbsoluteFill style={{ background: C.deep }}>
      {T.scenes.map((s, i) => {
        const S = SCENES[s.id];
        const from = i === 0 ? s.from : s.from - OVERLAP;
        const dur = s.durationInFrames + (i === 0 ? 0 : OVERLAP);
        return S ? <Sequence key={s.id} from={from} durationInFrames={dur} name={s.id}><SceneIn S={S} first={i === 0} /></Sequence> : null;
      })}
      <Grain opacity={0.035} />
      <Captions hidden={hideCaptions} bottom={26} />
      <Audio src={staticFile("audio/music.mp3")} volume={musicVolume} />
      {T.scenes.flatMap((s) => s.lines).map((l, i) => (
        <Sequence key={`vo${i}`} from={l.startFrame} durationInFrames={l.durationFrames} name={`vo ${l.text.slice(0, 18)}`}>
          <Audio src={staticFile(l.file)} volume={1} />
        </Sequence>
      ))}
      {effects().map((x, i) => (
        <Sequence key={`fx${i}`} from={x.at} durationInFrames={x.dur ?? 120} name={`fx ${x.file}`}>
          <Audio src={staticFile(`audio/sfx/${x.file}.mp3`)} volume={x.vol} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
