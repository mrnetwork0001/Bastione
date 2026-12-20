import { useState, type CSSProperties, type ReactNode } from "react";
import { GlyphCheck, GlyphCopy } from "./icons";

/* ---------------------------------------------------------------------------
 * Badge — hairline pill (Quorate) / stamp variant (Truvian)
 * ------------------------------------------------------------------------- */

export function Badge({
  children,
  tone = "slate",
  className = "",
  stamp = false,
}: {
  children: ReactNode;
  tone?: "slate" | "mint" | "indigo" | "amber" | "rose" | "sky";
  className?: string;
  stamp?: boolean;
}) {
  const stampTone =
    tone === "mint" || tone === "indigo" || tone === "sky"
      ? "blue"
      : tone === "amber"
        ? "warn"
        : tone === "rose"
          ? "bad"
          : "flat";
  if (stamp) {
    return (
      <span className={`stamp ${stampTone === "flat" ? "" : stampTone} ${className}`}>
        {children}
      </span>
    );
  }
  const tones: Record<string, string> = {
    slate: "bg-white/[0.04] text-slate-300 ring-1 ring-white/10",
    mint: "bg-emerald-500/15 text-emerald-200 ring-1 ring-emerald-400/30",
    indigo: "bg-indigo-500/15 text-indigo-200 ring-1 ring-indigo-400/30",
    amber: "bg-amber-400/10 text-amber-300 ring-1 ring-amber-400/25",
    rose: "bg-rose-500/10 text-rose-300 ring-1 ring-rose-400/30",
    sky: "bg-sky-500/10 text-sky-300 ring-1 ring-sky-400/30",
  };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-[2px] px-2 py-1 font-mono text-[10px] font-medium uppercase leading-none tracking-[0.08em] ${tones[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

/* ---------------------------------------------------------------------------
 * Button — Quorate pill (primary / ghost) + outline / danger variants
 * ------------------------------------------------------------------------- */

export function Button({
  children,
  onClick,
  disabled,
  variant = "primary",
  size = "md",
  className = "",
  title,
}: {
  children: ReactNode;
  onClick?: () => unknown;
  disabled?: boolean;
  variant?: "primary" | "secondary" | "ghost" | "danger" | "outline";
  size?: "sm" | "md";
  className?: string;
  title?: string;
}) {
  const sizes = {
    sm: "pill-sm",
    md: "",
  };
  let base = "pill";
  if (variant === "secondary" || variant === "outline" || variant === "ghost") base = "pill-ghost";
  if (variant === "ghost") base += " !bg-transparent !shadow-none hover:!bg-white/[0.06]";
  if (variant === "danger")
    base =
      "inline-flex items-center justify-center gap-1.5 rounded-[2px] bg-rose-500/85 px-4 py-2 text-sm font-medium text-white transition-all hover:bg-rose-400 active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed";
  return (
    <button
      type="button"
      title={title}
      onClick={() => void onClick?.()}
      disabled={disabled}
      className={`${base} ${sizes[size]} ${className}`}
    >
      {children}
    </button>
  );
}

/* ---------------------------------------------------------------------------
 * Card / Panel
 * ------------------------------------------------------------------------- */

export function Card({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={`panel ${className}`}>{children}</div>;
}

export function Copyable({
  value,
  display,
  className = "",
}: {
  value: string;
  display?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch {
      /* ignore */
    }
  };
  return (
    <button
      type="button"
      onClick={() => void copy()}
      title={`Copy ${value}`}
      className={`mono group inline-flex max-w-full items-center gap-1 truncate rounded px-1.5 py-0.5 text-[11px] text-slate-300 transition-colors hover:bg-white/[0.06] hover:text-emerald-200 ${className}`}
    >
      <span className="truncate">{display ?? value}</span>
      {copied ? (
        <GlyphCheck className="h-3 w-3 shrink-0 text-emerald-300" />
      ) : (
        <GlyphCopy className="h-3 w-3 shrink-0 opacity-40 group-hover:opacity-90" />
      )}
    </button>
  );
}

export function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block font-mono text-[10.5px] font-medium uppercase tracking-[0.14em] text-slate-400">
        {label}
      </span>
      {children}
      {hint && <span className="mt-1 block text-[11px] leading-relaxed text-slate-500">{hint}</span>}
    </label>
  );
}

export const inputClass = "field-input";

export function StepCard({
  step,
  title,
  subtitle,
  done,
  children,
  accent = "mint",
}: {
  step: number;
  title: string;
  subtitle?: string;
  done?: boolean;
  children: ReactNode;
  accent?: "mint" | "indigo" | "amber";
}) {
  const accentColor =
    accent === "amber" ? "#ff9a4a" : "#d4f24a";
  return (
    <Card className="card-stamp panel-lift overflow-hidden">
      <div className="flex items-start gap-3.5 border-b border-white/[0.08] px-5 py-4 sm:px-6">
        <div
          className="mono flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[12px] font-semibold"
          style={{
            color: done ? "#161b04" : "#9ba1a9",
            background: done ? accentColor : "rgba(255,255,255,0.05)",
            boxShadow: done
              ? `0 8px 22px -10px ${accentColor}`
              : "inset 0 0 0 1px rgba(255,255,255,0.12)",
          }}
        >
          {done ? <GlyphCheck className="h-4 w-4" /> : String(step).padStart(2, "0")}
        </div>
        <div className="min-w-0 flex-1">
          <div className="kicker mb-1">
            STEP {String(step).padStart(2, "0")} <b>·</b> {done ? "COMPLETE" : "PENDING"}
          </div>
          <h3 className="display-m !text-[19px] text-slate-50">{title}</h3>
          {subtitle && (
            <p className="mt-1 max-w-2xl text-[12.5px] leading-relaxed text-slate-400">
              {subtitle}
            </p>
          )}
        </div>
      </div>
      <div className="px-5 py-5 sm:px-6">{children}</div>
    </Card>
  );
}

export function Stat({
  label,
  value,
  mono,
  tone,
}: {
  label: string;
  value: ReactNode;
  mono?: boolean;
  tone?: "mint" | "rose" | "amber" | "indigo";
}) {
  const color =
    tone === "mint"
      ? "text-emerald-200"
      : tone === "rose"
        ? "text-rose-300"
        : tone === "amber"
          ? "text-amber-300"
          : tone === "indigo"
            ? "text-indigo-200"
            : "text-slate-100";
  return (
    <div className="glass-soft rounded-xl px-3 py-2.5">
      <div className="font-mono text-[9.5px] font-medium uppercase tracking-[0.14em] text-slate-500">
        {label}
      </div>
      <div
        className={`mt-1 truncate text-sm font-semibold ${color} ${mono ? "mono" : ""}`}
      >
        {value}
      </div>
    </div>
  );
}

export function KeyValue({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5 text-xs">
      <span className="shrink-0 font-mono text-[10px] uppercase tracking-[0.12em] text-slate-500">
        {label}
      </span>
      <span className="mono min-w-0 truncate text-right text-[11.5px] text-slate-200">
        {children}
      </span>
    </div>
  );
}

/** Small corner-tick figure wrapper with a caption line (Truvian / Qorva). */
export function Figure({
  caption,
  meta,
  children,
  className = "",
  style,
}: {
  caption: string;
  meta?: string;
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <figure className={`fig-frame rounded-lg p-5 sm:p-6 ${className}`} style={style}>
      <figcaption className="fig-cap mb-4">
        <span>
          <b>FIG.</b> {caption}
        </span>
        {meta && <span>{meta}</span>}
      </figcaption>
      {children}
    </figure>
  );
}
