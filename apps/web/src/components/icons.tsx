import type { ReactNode } from "react";

/**
 * Bastione's own glyph set. Drawn on a 24 grid with square caps and mitred
 * joins so the marks match the sharp-cornered interface; a filled square is
 * the recurring "lattice node".
 */
export type Glyph = (props: { className?: string }) => ReactNode;

function make(body: ReactNode): Glyph {
  return function GlyphIcon({ className }) {
    return (
      <svg
        viewBox="0 0 24 24"
        className={className}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        strokeLinecap="square"
        strokeLinejoin="miter"
        aria-hidden="true"
      >
        {body}
      </svg>
    );
  };
}

/** A filled lattice node. */
const node = (x: number, y: number, s = 2) => <rect x={x} y={y} width={s} height={s} fill="currentColor" stroke="none" />;

/**
 * Concept marks are sigils on a 3 x 3 lattice (nodes numbered 0-8, row by
 * row): faint dots for the lattice, a path through some of them, and a filled
 * square on each node the path touches. `extra` lights nodes off the path.
 */
function sigil(paths: number[][], extra: number[] = []): Glyph {
  const at = (n: number) => [4 + (n % 3) * 8, 4 + Math.floor(n / 3) * 8] as const;
  const lit = new Set([...paths.flat(), ...extra]);
  return make(
    <>
      {Array.from({ length: 9 }, (_, n) => {
        const [x, y] = at(n);
        return lit.has(n) ? (
          <rect key={n} x={x - 1.6} y={y - 1.6} width="3.2" height="3.2" fill="currentColor" stroke="none" />
        ) : (
          <rect key={n} x={x - 0.75} y={y - 0.75} width="1.5" height="1.5" fill="currentColor" stroke="none" opacity="0.38" />
        );
      })}
      {paths
        .filter((p) => p.length > 1)
        .map((p, i) => (
          <path key={`p${i}`} strokeWidth={1.25} d={p.map((n, j) => `${j ? "L" : "M"}${at(n).join(" ")}`).join("")} />
        ))}
    </>,
  );
}

/** Overview: an open frame. */
export const GlyphOverview = sigil([[0,2],[0,6,8]]);

/** Vault: a closed wall around one held node. */
export const GlyphVault = sigil([[0,2,8,6,0]], [4]);

/** Agent: authority branching out from the centre. */
export const GlyphAgent = sigil([[1,4,3],[4,5]], [4]);

/** Key: a shaft with one tooth. */
export const GlyphKey = sigil([[3,5,8]], [3]);

/** Lock: a closed wall, barred. */
export const GlyphLock = sigil([[0,2,8,6,0],[3,5]]);

/** Upgrade: two rising chevrons. */
export const GlyphUpgrade = sigil([[3,1,5],[6,4,8]]);

/** Scan: two brackets around a target. */
export const GlyphScan = sigil([[1,0,3],[5,8,7]], [4]);

/** Wallet: a band over a base. */
export const GlyphWallet = sigil([[0,2,5,3,0],[6,8]]);

/** Threat: a broken cross. */
export const GlyphThreat = sigil([[0,8],[2,6]], [4]);

/** Shield: a shield traced on the lattice. */
export const GlyphShield = sigil([[0,2,5,7,3,0]], [4]);

/** Passkey: an arch over one node. */
export const GlyphPasskey = sigil([[6,0,2,8]], [4]);

/** Budget: three bars running down. */
export const GlyphBudget = sigil([[0,2],[3,4],[6]]);

/** Receipt: three ruled lines. */
export const GlyphReceipt = sigil([[0,2],[3,5],[6,7]]);

/** Contract: an open bracket with an entry. */
export const GlyphContract = sigil([[2,0,6,8],[4,5]]);

/** Chip: a cross between four pins. */
export const GlyphChip = sigil([[1,7],[3,5]], [0,2,6,8]);

/** Quorum: three linked signers. */
export const GlyphQuorum = sigil([[1,6,8,1]]);

/** Frozen: a six-armed crystal. */
export const GlyphFrozen = sigil([[0,8],[2,6],[3,5]]);

/** Active: one lit node. */
export const GlyphActive = sigil([[1,7]], [4]);

export const GlyphCheck = make(<path d="M5 12.5l4.5 4.5L19 7" />);

/** Home: a gatehouse. */
export const GlyphHome = make(<path d="M4 20V10l8-6 8 6v10h-6v-5h-4v5z" />);

/** Reset: an open octagon with a return corner. */
export const GlyphReset = make(<path d="M4 4v5h5M5.5 9L8 5h8l4 4v6l-4 4H8l-4-4" />);

/** Done: a checked box. */
export const GlyphDone = make(
  <>
    <rect x="4" y="4" width="16" height="16" />
    <path d="M8 12.5l3 3 5-6.5" />
  </>,
);

/** Failed: a crossed box. */
export const GlyphFailed = make(
  <>
    <rect x="4" y="4" width="16" height="16" />
    <path d="M9 9l6 6M15 9l-6 6" />
  </>,
);

/** Refused: a warning triangle. */
export const GlyphWarn = make(
  <>
    <path d="M12 4l9 16H3z" />
    <path d="M12 10v4" />
    {node(11.25, 16, 1.5)}
  </>,
);

/** Pending: a quarter frame, made to spin. */
export const GlyphPending = make(<path d="M12 3h9v9" />);

export const GlyphExternal = make(<path d="M10 5H5v14h14v-5M14 4h6v6M20 4l-9 9" />);

export const GlyphCopy = make(
  <>
    <rect x="8" y="8" width="12" height="12" />
    <path d="M16 8V4H4v12h4" />
  </>,
);

export const GlyphMenu = make(<path d="M4 7h16M4 12h16M4 17h10" />);

export const GlyphDown = make(<path d="M12 4v15M6 13l6 6 6-6" />);
