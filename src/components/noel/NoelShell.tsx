import Image from "next/image";
import { ExpertImage } from "@/components/experts/ExpertImage";
import type { CardExpert } from "@/lib/coffret";

// Le décor du coffret : nuit violette, accents or, carte noir et or. Pensé d'abord pour un téléphone (360–430 px).

export const INPUT =
  "h-12 w-full rounded-xl border border-white/20 bg-white/10 px-4 text-[16px] text-white placeholder:text-white/40 outline-none focus:border-[#E8C766] focus:ring-2 focus:ring-[#E8C766]/40 aria-[invalid=true]:border-[#FF8A7A]";
export const GOLD = "text-[#E8C766]";
export const GOLD_BUTTON =
  "inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-[#F1D98A] to-[#C9A23F] px-5 text-[16px] font-bold text-[#1A1030] shadow-[0_10px_30px_-12px_rgba(232,199,102,.7)] transition-opacity hover:opacity-95 disabled:opacity-60";
export const GHOST_LINK = "inline-flex min-h-11 items-center justify-center rounded-2xl border border-[#E8C766]/50 px-5 text-[15px] font-semibold text-[#F3E3AE] hover:bg-white/5";

export function NoelShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-[100dvh] flex-col items-center overflow-x-hidden bg-[radial-gradient(70%_38%_at_50%_100%,rgba(232,199,102,.16)_0%,transparent_70%),radial-gradient(120%_80%_at_50%_0%,#3B1F7A_0%,#1B0E3D_45%,#0C0620_100%)] px-4 pt-6 text-white sm:pt-10">
      <style>{FESTIVE_CSS}</style>
      <Snow />
      <main className="relative z-10 flex w-full max-w-[440px] flex-col gap-6 sm:my-auto">
        <span className="inline-flex self-start rounded-full bg-white px-3 py-1.5 shadow-[0_6px_20px_-8px_rgba(232,199,102,.6)]">
          <Image src="/yelema-long.png" alt="Yelema" width={69} height={20} priority className="h-5 w-auto" />
        </span>
        {children}
      </main>
      <footer className="relative z-10 mt-auto flex w-full max-w-[520px] flex-col items-center pb-5 pt-10">
        {/* L'astérisque Yelema (le fichier du site), en filigrane au-dessus de la guirlande. */}
        <Image src="/fleur.svg" alt="" aria-hidden width={45} height={40} className="mb-5 h-10 w-auto opacity-35" />
        <Garland />
        <p className={`-mt-1 text-center text-[12px] ${GOLD} opacity-80`}>Coffret de Noël 2026</p>
      </footer>
    </div>
  );
}

// La fête, en CSS et en SVG seulement (quelques Ko, aucune image) : neige qui tombe, guirlande d'ampoules qui scintillent.
// Rien ne bouge pour qui a demandé moins d'animations ; tout reste derrière le texte et ne capte aucun toucher.
export const FESTIVE_CSS = `
@keyframes noel-fall{from{transform:translate3d(0,-16px,0)}to{transform:translate3d(var(--noel-dx,0),104vh,0)}}
@keyframes noel-twinkle{0%,100%{opacity:.7;transform:scale(.85)}50%{opacity:1;transform:scale(1)}}
.noel-flake{position:absolute;top:0;border-radius:9999px;background:#fff;animation:noel-fall linear infinite;will-change:transform}
.noel-twinkle{transform-box:fill-box;transform-origin:center;animation:noel-twinkle 2.6s ease-in-out infinite}
@media (prefers-reduced-motion:reduce){.noel-flake{display:none}.noel-twinkle{animation:none;opacity:.9}}
`;

// [gauche %, taille px, opacité, durée s, départ s, dérive px] : fixe, pour un rendu identique serveur et navigateur.
const FLAKES: [number, number, number, number, number, number][] = [
  [4, 4, 0.75, 14, -2, 18], [11, 3, 0.65, 11, -7, -12], [19, 4, 0.7, 16, -11, 14], [27, 3, 0.6, 12, -4, -16],
  [35, 3, 0.65, 15, -9, 10], [43, 4, 0.75, 13, -1, -14], [51, 3, 0.6, 17, -13, 16], [59, 4, 0.7, 12, -6, -10],
  [67, 3, 0.65, 14, -10, 12], [75, 4, 0.75, 16, -3, -18], [83, 3, 0.6, 11, -8, 14], [91, 4, 0.7, 15, -12, -12],
  [96, 3, 0.65, 13, -5, -14], [8, 3, 0.55, 18, -15, 10], [47, 3, 0.55, 19, -16, -10], [71, 3, 0.55, 20, -17, 12],
];

export function Snow({ tint = "#fff", scope = "fixed" }: { tint?: string; scope?: "fixed" | "absolute" } = {}) {
  return (
    <div aria-hidden className={`pointer-events-none ${scope} inset-0 z-0 overflow-hidden`}>
      {FLAKES.map(([left, size, opacity, duration, delay, dx], i) => (
        <span
          key={i}
          className="noel-flake"
          style={{ left: `${left}%`, width: size, height: size, opacity, background: tint, animationDuration: `${duration}s`, animationDelay: `${delay}s`, ["--noel-dx" as string]: `${dx}px` }}
        />
      ))}
    </div>
  );
}

// Une guirlande en arc (courbe de Bézier) et ses ampoules or, corail et lavande, réparties le long du fil.
const BULB_COLORS = ["#E8C766", "#E4765A", "#C5C4FF"];
const BULBS = Array.from({ length: 9 }, (_, i) => {
  const t = (i + 0.5) / 9;
  const x = 2 * (1 - t) * t * 200 + t * t * 400;
  const y = (1 - t) * (1 - t) * 14 + 2 * (1 - t) * t * 78 + t * t * 14;
  return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, color: BULB_COLORS[i % 3], delay: (i % 4) * 0.55 };
});

export function Garland({ className = "h-auto w-full max-w-[400px]" }: { className?: string } = {}) {
  return (
    <svg aria-hidden viewBox="0 0 400 96" className={className} fill="none">
      <path d="M0 14 Q200 78 400 14" stroke="#E8C766" strokeOpacity=".7" strokeWidth="1.6" />
      {BULBS.map((b, i) => (
        <g key={i}>
          <line x1={b.x} y1={b.y} x2={b.x} y2={b.y + 5} stroke="#E8C766" strokeOpacity=".6" strokeWidth="1.4" />
          <circle cx={b.x} cy={b.y + 12} r="12" fill={b.color} opacity=".22" />
          <circle className="noel-twinkle" style={{ animationDelay: `${b.delay}s` }} cx={b.x} cy={b.y + 12} r="6" fill={b.color} />
        </g>
      ))}
    </svg>
  );
}

/** La carte noir et or : le visage de l'Expert, son nom, son métier et son cadeau. */
export function ExpertCard({ expert, photoUrl, children }: { expert: CardExpert; photoUrl: string | null; children?: React.ReactNode }) {
  return (
    <section className="rounded-[26px] border border-[#E8C766]/40 bg-gradient-to-b from-[#17112B] to-[#0B0716] p-5 shadow-[0_30px_60px_-30px_rgba(0,0,0,.8)]">
      <div className="flex items-center gap-4">
        <span className="relative grid size-20 shrink-0 place-items-center overflow-hidden rounded-full bg-[#2A1C55] ring-2 ring-[#E8C766]">
          <span aria-hidden className={`font-display text-3xl font-bold ${GOLD}`}>{(expert.name.trim()[0] ?? "?").toUpperCase()}</span>
          {photoUrl && <ExpertImage src={photoUrl} size={80} priority className="absolute inset-0 size-full object-cover" />}
        </span>
        <div className="min-w-0">
          <p className="font-display text-[24px] font-bold leading-tight">{expert.name}</p>
          {expert.role && <p className="text-[14px] text-white/70">{expert.role}</p>}
        </div>
      </div>
      {expert.gift && (
        <p className="mt-4 rounded-2xl bg-white/5 px-4 py-3 text-[15px]">
          <span className={`block text-[12px] font-semibold uppercase tracking-wide ${GOLD}`}>Ton cadeau</span>
          {expert.gift}
        </p>
      )}
      {children}
    </section>
  );
}

export function NoelHeading({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <header>
      <p className={`flex items-center gap-2 text-[13px] font-semibold uppercase tracking-[0.18em] ${GOLD}`}>
        <svg aria-hidden viewBox="0 0 16 16" className="noel-twinkle size-3.5 shrink-0" fill="currentColor">
          <path d="M8 0c.5 4.2 3.3 7 8 8-4.7 1-7.5 3.8-8 8-.5-4.2-3.3-7-8-8 4.7-1 7.5-3.8 8-8Z" />
        </svg>
        Coffret de Noël
      </p>
      <h1 className="mt-1 font-display text-[28px] font-bold leading-tight tracking-tight">{title}</h1>
      {children ? <p className="mt-2 text-[15px] text-white/80">{children}</p> : null}
    </header>
  );
}
