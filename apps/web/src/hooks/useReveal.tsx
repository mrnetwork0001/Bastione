import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ElementType,
  type ReactNode,
} from "react";

/**
 * Scroll reveal (Qorva pattern). Arms an element hidden, then flips it to
 * `data-reveal="shown"` the first time it enters the viewport. Falls back to
 * visible immediately when IntersectionObserver is unavailable or the visitor
 * prefers reduced motion.
 */
export function useReveal<T extends HTMLElement = HTMLDivElement>(delayMs = 0) {
  const ref = useRef<T | null>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (
      typeof IntersectionObserver === "undefined" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      setShown(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setShown(true);
            io.disconnect();
          }
        }
      },
      { threshold: 0.01, rootMargin: "0px 0px -36px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return {
    ref,
    shown,
    style: { "--at": `${delayMs}ms` } as CSSProperties,
  };
}

export function Reveal({
  children,
  as: Tag = "div",
  className = "",
  delay = 0,
}: {
  children: ReactNode;
  as?: ElementType;
  className?: string;
  delay?: number;
}) {
  const { ref, shown, style } = useReveal<HTMLElement>(delay);
  return (
    <Tag
      ref={ref as never}
      className={className}
      data-reveal={shown ? "shown" : "armed"}
      style={style}
    >
      {children}
    </Tag>
  );
}

/** Splits a headline into word-rise spans (`.rw > span`) with staggered delays. */
export function Words({ text, offset = 0 }: { text: string; offset?: number }) {
  return (
    <>
      {text.split(" ").map((word, i) => (
        <span key={`${word}-${i}`}>
          <span className="rw" style={{ "--w": i + offset } as CSSProperties}>
            <span>{word}</span>
          </span>
          {i < text.split(" ").length - 1 ? " " : null}
        </span>
      ))}
    </>
  );
}
