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

/** Overview: an uneven four-panel board. */
export const GlyphOverview = make(
  <>
    <rect x="4" y="4" width="7" height="7" />
    <rect x="14" y="4" width="6" height="4" />
    <rect x="14" y="11" width="6" height="9" />
    <rect x="4" y="14" width="7" height="6" />
  </>,
);

/** Vault: a bastion tower with battlements and a strongbox dial. */
export const GlyphVault = make(
  <>
    <path d="M4 20V4h4v3h2.5V4h3v3H16V4h4v16z" />
    {node(10.5, 12, 3)}
  </>,
);

/** Agent: a square head with an antenna node. */
export const GlyphAgent = make(
  <>
    <rect x="5" y="9" width="14" height="10" />
    <path d="M12 9V5" />
    {node(11, 3)}
    {node(8.5, 13)}
    {node(13.5, 13)}
  </>,
);

/** Key: a square bow with two teeth. */
export const GlyphKey = make(
  <>
    <rect x="3" y="9" width="6" height="6" />
    <path d="M9 12h12M17 12v4M21 12v3" />
  </>,
);

/** Lock: a squared shackle and keyhole. */
export const GlyphLock = make(
  <>
    <rect x="5" y="11" width="14" height="9" />
    <path d="M8 11V4h8v7" />
    {node(11, 14, 2)}
  </>,
);

/** Upgrade: two chevrons rising. */
export const GlyphUpgrade = make(<path d="M5 12l7-7 7 7M5 19l7-7 7 7" />);

/** Scanner: a viewfinder locked on one node. */
export const GlyphScan = make(
  <>
    <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />
    {node(10.5, 10.5, 3)}
  </>,
);

export const GlyphCheck = make(<path d="M5 12.5l4.5 4.5L19 7" />);

/** Wallet: a case with a clasp. */
export const GlyphWallet = make(
  <>
    <rect x="3" y="6" width="18" height="13" />
    <path d="M15 11h6v4h-6z" />
  </>,
);

/** Home: a gatehouse. */
export const GlyphHome = make(<path d="M4 20V10l8-6 8 6v10h-6v-5h-4v5z" />);

/** Reset: an open octagon with a return corner. */
export const GlyphReset = make(<path d="M4 4v5h5M5.5 9L8 5h8l4 4v6l-4 4H8l-4-4" />);

const shield = "M12 3l8 3v6l-8 9-8-9V6z";

/** Threat: a shield with a warning mark. */
export const GlyphThreat = make(
  <>
    <path d={shield} />
    <path d="M12 8v4" />
    {node(11.25, 14, 1.5)}
  </>,
);

/** Protected: a shield with a check. */
export const GlyphShield = make(
  <>
    <path d={shield} />
    <path d="M8.5 11l2.5 2.5L15.5 9" />
  </>,
);

/** Passkey: nested arches, a squared fingerprint. */
export const GlyphPasskey = make(<path d="M4 20V5h16v15M8 20V9h8v11M12 20v-7" />);

/** Budget: a meter that is part spent. */
export const GlyphBudget = make(
  <>
    <rect x="3" y="8" width="18" height="8" />
    <rect x="5.5" y="10.5" width="8" height="3" fill="currentColor" stroke="none" />
  </>,
);

/** Receipt: a torn slip. */
export const GlyphReceipt = make(<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6" />);

/** Contract: a page of code. */
export const GlyphContract = make(<path d="M6 3h9l4 4v14H6zM10.5 11L8 13.5l2.5 2.5M13.5 11l2.5 2.5-2.5 2.5" />);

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

/** Native verification: a chip. */
export const GlyphChip = make(
  <>
    <rect x="6" y="6" width="12" height="12" />
    {node(10, 10, 4)}
    <path d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3" />
  </>,
);

/** Guardians: three linked nodes, a quorum. */
export const GlyphQuorum = make(
  <>
    <rect x="9" y="3" width="6" height="6" />
    <rect x="3" y="15" width="6" height="6" />
    <rect x="15" y="15" width="6" height="6" />
    <path d="M12 9v3M6 15v-3h12v3" />
  </>,
);

/** Frozen: a six-armed crystal. */
export const GlyphFrozen = make(<path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9" />);

/** Active: a lit node. */
export const GlyphActive = make(
  <>
    <rect x="9" y="9" width="6" height="6" />
    <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
  </>,
);
