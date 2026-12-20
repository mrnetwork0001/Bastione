import { useEffect, useRef } from "react";

const STEP = 56; // matches the .grid-paper spacing, so nodes sit on the drawn grid
const REACH = 280; // how far the cursor bends the lattice, in px
const ACCENT = "212, 242, 74";

/**
 * The hero's interactive lattice: nodes on the grid intersections light up and
 * bend away from the cursor, a click sends a pulse across them, and a slow
 * wave keeps it alive where there is no cursor. Nothing moves when the visitor
 * asks for reduced motion.
 */
export function HeroLattice() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const host = canvas?.parentElement;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !host || !ctx) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let w = 0;
    let h = 0;
    let raf = 0;
    let visible = true;
    const target = { x: -9999, y: -9999 };
    const ptr = { x: -9999, y: -9999 };
    let pulses: Array<{ x: number; y: number; t: number }> = [];

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = host.clientWidth;
      h = host.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const local = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const onMove = (e: PointerEvent) => {
      const p = local(e);
      const inside = p.x >= 0 && p.y >= 0 && p.x <= w && p.y <= h;
      target.x = inside ? p.x : -9999;
      target.y = inside ? p.y : -9999;
      if (inside) {
        if (ptr.x < -999) Object.assign(ptr, p);
        host.style.setProperty("--mx", `${p.x}px`);
        host.style.setProperty("--my", `${p.y}px`);
        host.dataset.pointer = "on";
      } else {
        delete host.dataset.pointer;
      }
    };
    const onDown = (e: PointerEvent) => {
      const p = local(e);
      pulses.push({ ...p, t: performance.now() });
      if (pulses.length > 4) pulses.shift();
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (!visible) return;
      if (target.x < -999) ptr.x = ptr.y = -9999;
      else {
        ptr.x += (target.x - ptr.x) * 0.16;
        ptr.y += (target.y - ptr.y) * 0.16;
      }
      pulses = pulses.filter((p) => now - p.t < 2200);
      ctx.clearRect(0, 0, w, h);

      const cols = Math.ceil(w / STEP) + 1;
      const rows = Math.ceil(h / STEP) + 1;
      const px = new Float32Array(cols * rows);
      const py = new Float32Array(cols * rows);
      const en = new Float32Array(cols * rows); // energy from the cursor and pulses
      const idle = new Float32Array(cols * rows);

      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          const k = j * cols + i;
          const x0 = i * STEP;
          const y0 = j * STEP;
          let x = x0;
          let y = y0;
          let e = 0;

          const dx = x0 - ptr.x;
          const dy = y0 - ptr.y;
          const d = Math.hypot(dx, dy);
          if (d < REACH) {
            const f = (1 - d / REACH) ** 2;
            e += f;
            if (d > 0.5) {
              x += (dx / d) * f * 20;
              y += (dy / d) * f * 20;
            }
          }
          for (const p of pulses) {
            const age = now - p.t;
            const qx = x0 - p.x;
            const qy = y0 - p.y;
            const q = Math.hypot(qx, qy);
            const band = Math.exp(-(((q - age * 0.55) / 46) ** 2)) * (1 - age / 2200);
            e += band * 0.9;
            if (q > 0.5) {
              x += (qx / q) * band * 10;
              y += (qy / q) * band * 10;
            }
          }
          const wave = 0.5 + 0.5 * Math.sin(now * 0.0007 - (x0 * 0.6 + y0) * 0.007);
          px[k] = x;
          py[k] = y;
          en[k] = Math.min(e, 1);
          idle[k] = 0.05 + 0.16 * wave ** 6;
        }
      }

      ctx.lineWidth = 1;
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          const k = j * cols + i;
          for (const n of [i + 1 < cols ? k + 1 : -1, j + 1 < rows ? k + cols : -1]) {
            if (n < 0) continue;
            const e = (en[k] + en[n]) / 2;
            if (e < 0.03) continue;
            ctx.strokeStyle = `rgba(${ACCENT}, ${Math.min(1, e * 0.85).toFixed(3)})`;
            ctx.beginPath();
            ctx.moveTo(px[k], py[k]);
            ctx.lineTo(px[n], py[n]);
            ctx.stroke();
          }
        }
      }
      for (let k = 0; k < px.length; k++) {
        const s = 2 + en[k] * 3.5;
        ctx.fillStyle = `rgba(${ACCENT}, ${Math.min(1, idle[k] + en[k] * 0.9).toFixed(3)})`;
        ctx.fillRect(px[k] - s / 2, py[k] - s / 2, s, s);
      }
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(host);
    const io = new IntersectionObserver(([entry]) => (visible = entry.isIntersecting));
    io.observe(host);
    window.addEventListener("pointermove", onMove, { passive: true });
    host.addEventListener("pointerdown", onDown);
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      window.removeEventListener("pointermove", onMove);
      host.removeEventListener("pointerdown", onDown);
    };
  }, []);

  return (
    <>
      <div className="hero-spot" aria-hidden="true" />
      <canvas ref={ref} className="hero-lattice" aria-hidden="true" />
    </>
  );
}
