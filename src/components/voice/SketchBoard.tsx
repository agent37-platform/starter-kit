"use client";

import localFont from "next/font/local";
import { useEffect, useMemo, useRef, useState } from "react";
import { BRAND, INK, sketchBoard, type SketchItem } from "@/lib/board-sketch";
import type { Board } from "@/lib/whiteboard";

const hand = localFont({ src: "../../app/fonts/caveat-latin-700-normal.woff2", weight: "700", display: "swap" });

/** Le temps d'un geste, en secondes : un mot long s'écrit plus lentement qu'un trait. */
const lasts = (i: SketchItem) => (i.kind === "text" ? 0.15 + i.text.length * 0.03 : 0.22);
/** Un tableau déjà bien rempli à l'ouverture ne fait pas attendre : tout est posé en douze secondes au plus. */
const LONGEST = 12;

/**
 * Le tableau blanc dessiné à la main (Leslie, 15/12, option A) : à chaque relecture du fichier de l'Expert, seuls les
 * traits nouveaux se dessinent, l'un après l'autre, sous le crayon qui porte son prénom ; le reste ne bouge pas.
 */
export function SketchBoard({ board, name }: { board: Board; name: string }) {
  const box = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const pen = useRef<HTMLDivElement>(null);
  const [narrow, setNarrow] = useState<boolean | null>(null);
  const drawn = useRef(new Set<string>());
  const timers = useRef<number[]>([]);
  /** Quand le crayon aura fini ce qu'il trace : une note ajoutée entre-temps attend son tour. */
  const busyUntil = useRef(0);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const size = new ResizeObserver(() => setNarrow(el.clientWidth < 720));
    size.observe(el);
    return () => size.disconnect();
  }, []);

  const sketch = useMemo(() => (narrow == null ? null : sketchBoard(board, narrow)), [board, narrow]);

  // Les traits nouveaux de cette version du tableau, dans l'ordre du geste, avec leur départ.
  useEffect(() => {
    const root = svg.current;
    if (!sketch || !root) return;
    const before = drawn.current;
    const fresh = sketch.items.filter((i) => !before.has(i.key));
    drawn.current = new Set(sketch.items.map((i) => i.key));
    if (!fresh.length || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const total = fresh.reduce((t, i) => t + lasts(i), 0);
    const pace = Math.min(1, LONGEST / total);
    const nodes = new Map([...root.querySelectorAll<SVGElement>("[data-k]")].map((n) => [n.dataset.k, n]));
    const start = Math.max(0, busyUntil.current - performance.now()) / 1000;
    let at = start;
    for (const item of fresh) {
      const node = nodes.get(item.key);
      if (!node) continue;
      const time = lasts(item) * pace;
      node.style.animationDelay = `${at}s`;
      node.style.animationDuration = `${time}s`;
      node.classList.add(item.kind === "text" ? "sketch-write" : "sketch-draw");
      timers.current.push(
        window.setTimeout(() => {
          const p = pen.current;
          const view = box.current;
          if (!p || !view) return;
          const frame = view.getBoundingClientRect();
          const b = node.getBoundingClientRect();
          // Le crayon reste dans la vue : sur un téléphone, le tableau suit ce qui s'écrit.
          if (b.bottom > frame.bottom - 24 || b.top < frame.top) view.scrollTo({ top: view.scrollTop + b.top - frame.top - frame.height / 2, behavior: "smooth" });
          p.style.opacity = "1";
          p.style.transitionDuration = `${time}s`;
          p.style.transform = `translate(${Math.min(b.right - frame.left, frame.width - 110)}px, ${b.bottom - frame.top + view.scrollTop - b.height * 0.25}px)`;
        }, at * 1000),
      );
      at += time;
    }
    busyUntil.current = performance.now() + at * 1000;
    timers.current.push(
      window.setTimeout(() => {
        if (pen.current && performance.now() >= busyUntil.current) pen.current.style.opacity = "0";
      }, at * 1000 + 900),
    );
  }, [sketch]);

  // À la fermeture, plus un geste ; le double passage de React en développement repart alors d'un tableau vierge.
  useEffect(
    () => () => {
      timers.current.forEach((t) => window.clearTimeout(t));
      timers.current = [];
      drawn.current = new Set();
      busyUntil.current = 0;
    },
    [],
  );

  return (
    <div ref={box} data-sketch="" className="relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
      {sketch && (
        <svg
          ref={svg}
          viewBox={`0 0 ${sketch.width} ${sketch.height}`}
          role="img"
          aria-label={[board.title, ...board.frames.map((f) => `${f.title} : ${f.notes.map((n) => [n.text, n.struck && "(abandonné)", n.unsure && "(à décider)", n.by, n.when].filter(Boolean).join(" ")).join(" ; ")}`)].join(". ")}
          className={`mx-auto block h-auto w-full [--sketch-lift:0%] dark:[--sketch-lift:38%] ${hand.className}`}
          style={{ maxWidth: sketch.width * 1.1 }}
        >
          {sketch.items.map((i) => {
            const color = i.color === INK ? "var(--ink)" : i.color === BRAND ? "var(--brand-ink)" : `color-mix(in srgb, ${i.color}, #fff var(--sketch-lift))`;
            return i.kind === "text" ? (
              <text key={i.key} data-k={i.key} x={i.x} y={i.y} fontSize={i.size} fill={color} textAnchor={i.anchor}>
                {i.text}
              </text>
            ) : (
              <path key={i.key} data-k={i.key} d={i.d} pathLength={1} fill="none" stroke={color} strokeWidth={i.width} strokeLinecap="round" strokeLinejoin="round" />
            );
          })}
        </svg>
      )}
      <div ref={pen} aria-hidden className="pointer-events-none absolute left-0 top-0 opacity-0 transition-[transform,opacity] ease-out">
        <svg width="30" height="30" viewBox="0 0 34 34" className="absolute bottom-0 left-0">
          <path d="M2 32l4-11L24 3a4 4 0 0 1 6 6L12 27z" fill="#301667" />
          <path d="M2 32l4-11 6 6z" fill="#FFD27A" />
        </svg>
        <span className="absolute bottom-3 left-7 whitespace-nowrap rounded-full bg-[#6250E4] px-2.5 py-1 text-[12px] font-semibold text-white">{name}</span>
      </div>
    </div>
  );
}
