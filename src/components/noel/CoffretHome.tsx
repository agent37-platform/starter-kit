"use client";

import Link from "next/link";
import { Gift, MessageCircle } from "lucide-react";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { useExpertsContext } from "@/components/experts/ExpertsProvider";
import { ExpertAvatar } from "@/components/experts/ExpertAvatar";
import { CallButton } from "@/components/voice/CallButton";
import { FESTIVE_CSS, Snow } from "@/components/noel/NoelShell";
import { callKeyOf, coffretCardOf, helloName } from "@/lib/coffret";
import { expertRank } from "@/lib/expert-cycle";
import { agentTabPath } from "@/lib/expert-tabs";
import type { Expert } from "@/lib/types";

// L'accueil d'un compte du coffret de Noël (Leslie, 14/12) : pas de chat d'entreprise ni de raccourcis, mais
// « Joyeuses fêtes » et une carte par Expert, avec son cadeau, Appeler et Écrire. Le reste de l'app ne change pas.
export function CoffretHome() {
  const { userEmail, userFirstName } = useWorkspace();
  const { experts, loading } = useExpertsContext();
  const team = [...experts].sort((a, b) => expertRank(a) - expertRank(b));
  const hello = helloName(userFirstName, userEmail);

  return (
    <div className="relative min-h-full shrink-0 overflow-hidden dark:[background:linear-gradient(180deg,color-mix(in_srgb,var(--brand)_35%,#0b0b12),color-mix(in_srgb,var(--brand)_55%,#101018))]">
      <style>{FESTIVE_CSS}</style>
      <Snow tint="#C9A23F" scope="absolute" />
      <div className="relative z-0 dark:hidden">
        <FirGarland className="block h-[96px] w-full sm:hidden" fit="slice" />
        <FirGarland className="hidden h-auto w-full sm:block" fit="meet" />
      </div>
      <div className="relative z-0 hidden dark:block">
        <LightsGarland className="block h-[96px] w-full sm:hidden" fit="slice" />
        <LightsGarland className="hidden h-auto w-full sm:block" fit="meet" />
      </div>
      <div className="relative z-10 mx-auto w-full max-w-[960px] px-4 pb-16 pt-2 sm:px-8 sm:pt-0">
        <h1 className="flex flex-col items-center justify-center gap-1 text-center font-display text-[30px] font-bold leading-tight tracking-tight text-ink sm:flex-row sm:gap-3 sm:text-[42px]">
          <Tree />
          <span className="dark:bg-[linear-gradient(180deg,#FFE08A_0%,#FFD25A_30%,#E9A21F_70%,#C77D16_100%)] dark:bg-clip-text dark:text-transparent">
            {hello ? `Joyeuses fêtes, ${hello}` : "Joyeuses fêtes"}
          </span>
        </h1>
        <p className="mt-2 text-center text-[15px] text-ink-2 dark:text-white/80">Tes Experts ont chacun un cadeau pour toi.</p>

        {loading && team.length === 0 ? (
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-hidden>
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="h-[214px] animate-pulse rounded-[22px] bg-soft" />
            ))}
          </div>
        ) : (
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {team.map((e) => (
              <GiftCard key={`${e.agentId}:${e.profileId}`} expert={e} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function GiftCard({ expert }: { expert: Expert }) {
  const card = coffretCardOf(expert);
  const key = callKeyOf(expert);
  const callee = key ? { key, name: expert.displayName, photoUrl: expert.photoUrl ?? null } : null;
  const subtitle = expert.title ?? expert.role ?? "";
  return (
    <section className="relative flex flex-col overflow-hidden rounded-[22px] border border-brand/20 bg-surface p-4 shadow-[0_14px_34px_-22px_rgb(0_0_0_/_0.35)] dark:border-white/15 dark:bg-white/[0.07] dark:shadow-none">
      <Ribbon />
      <div className="flex items-center gap-3 pr-8">
        <span className="shrink-0 rounded-full ring-[3px] ring-[#FFD25A] ring-offset-2 ring-offset-surface dark:ring-offset-transparent">
          <ExpertAvatar expert={expert} size="lg" />
        </span>
        <div className="min-w-0">
          <p className="truncate font-display text-[19px] font-bold leading-tight text-ink">{expert.displayName}</p>
          {subtitle && <p className="truncate text-[13.5px] text-ink-3">{subtitle}</p>}
        </div>
      </div>
      {card && (
        <p className="mt-3 flex items-start gap-2 rounded-2xl bg-tint px-3 py-2.5 text-[14.5px] font-semibold text-ink dark:bg-[#FFD25A]/15 dark:text-[#FFF3CF]">
          <Gift className="mt-0.5 size-4 shrink-0 text-brand-ink dark:text-[#FFD25A]" aria-hidden />
          <span>
            <span className="block text-[11.5px] font-bold uppercase tracking-wide text-brand-ink dark:text-[#FFD25A]">Ton cadeau</span>
            {card.gift}
          </span>
        </p>
      )}
      <div className="mt-auto flex gap-2 pt-4">
        {callee && <CallButton expert={callee} className="h-11 flex-1 rounded-full bg-brand text-[14.5px] text-on-brand hover:bg-brand/90 dark:bg-[linear-gradient(180deg,#FFD25A,#E9A21F)] dark:text-[#1d1830] dark:hover:brightness-105" />}
        <Link
          href={agentTabPath(expert.agentId, "chat", expert.profileId)}
          className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-full border border-line bg-surface text-[14.5px] font-semibold text-ink hover:bg-soft dark:border-white/40 dark:bg-transparent dark:text-white dark:hover:bg-white/10"
        >
          <MessageCircle className="size-4" aria-hidden />
          Écrire
        </Link>
      </div>
    </section>
  );
}

/** Un petit sapin qui brille : ses boules scintillent (rien ne bouge pour qui a demandé moins d'animations). */
function Tree() {
  return (
    <svg aria-hidden viewBox="0 0 32 40" className="h-9 w-auto shrink-0 sm:h-11">
      <path className="noel-twinkle" d="M16 0l1.6 3.4 3.7.4-2.8 2.5.8 3.6L16 8.1l-3.3 1.8.8-3.6-2.8-2.5 3.7-.4z" fill="#E8C766" />
      <path d="M16 9 6 21h5L4 30h24l-7-9h5z" fill="#2F8F5B" />
      <rect x="14" y="30" width="4" height="6" rx="1" fill="#8A5A2B" />
      <circle className="noel-twinkle" cx="12" cy="20" r="1.6" fill="#E4765A" />
      <circle className="noel-twinkle" style={{ animationDelay: ".8s" }} cx="19.5" cy="17" r="1.5" fill="#E8C766" />
      <circle className="noel-twinkle" style={{ animationDelay: "1.4s" }} cx="21" cy="26" r="1.6" fill="#C5C4FF" />
      <circle className="noel-twinkle" style={{ animationDelay: ".4s" }} cx="11" cy="27" r="1.5" fill="#E8C766" />
    </svg>
  );
}

/** Le ruban doré, noué en haut à droite de la carte. */
function Ribbon() {
  return (
    <svg aria-hidden viewBox="0 0 40 40" className="pointer-events-none absolute right-2 top-2 size-9">
      <path d="M20 18c-4-8-12-9-12-4s8 5 12 4Zm0 0c4-8 12-9 12-4s-8 5-12 4Z" fill="#E8C766" />
      <path d="M18 19l-5 12 4-2 2 4 2-13zm4 0l5 12-4-2-2 4-2-13z" fill="#C9A23F" />
      <circle cx="20" cy="18" r="2.6" fill="#B8892A" />
    </svg>
  );
}

// Pas de dégradé SVG : la guirlande du téléphone est cachée sur ordinateur, et un dégradé posé dans un
// SVG caché ne se dessine plus ailleurs.
// Les guirlandes du haut de l'accueil (Leslie, 20/12 : « une plus jolie guirlande ») : en clair, un sapin
// touffu, lumières chaudes, nœuds dorés et boules à la couleur de l'entreprise ; en sombre, un fil de
// lumières et d'étoiles dorées sur la nuit de l'entreprise. Tout est calculé une fois, à l'identique
// côté serveur et navigateur.
const SWAGS = 5;
const W = 1240;
const SW = W / SWAGS;
const r1 = (n: number) => Math.round(n * 10) / 10;

function swagY(x: number, depth: number): number {
  const t = (x % SW) / SW;
  return 18 + depth * 4 * t * (1 - t);
}

// Un tirage pseudo-aléatoire à graine fixe : les aiguilles tombent toujours au même endroit.
function seeded(seed: number) {
  let s = seed;
  return () => (s = (s * 9301 + 49297) % 233280) / 233280;
}

const NEEDLE_GREENS = ["#1B5E3B", "#24774A", "#2F8F5B", "#3FA36B", "#174F33"];
// Une aiguille = un trait ; les traits d'une même teinte vont dans un seul chemin (5 en tout, léger à
// dessiner sur un téléphone d'entrée de gamme).
const NEEDLES = (() => {
  const rnd = seeded(7);
  const paths = NEEDLE_GREENS.map(() => [] as string[]);
  for (let i = 0; i < 1100; i++) {
    const x = rnd() * W;
    const y = swagY(x, 88) + (rnd() - 0.5) * 22;
    const a = rnd() * Math.PI * 2;
    const l = 7 + rnd() * 9;
    paths[i % 5].push(`M${r1(x)} ${r1(y)}L${r1(x + Math.cos(a) * l)} ${r1(y + Math.sin(a) * l)}`);
  }
  return paths.map((d, i) => ({ d: d.join(""), c: NEEDLE_GREENS[i] }));
})();

// Les boules : une sur trois prend la couleur de l'entreprise, les autres restent or et rouge.
const FIR_BALLS = [100, 310, 520, 720, 930, 1130].map((x, k) => ({ x, len: [30, 22, 36, 26, 32, 24][k], r: k % 2 ? 11 : 13, c: ["var(--brand)", "#E9A21F", "#C8323C"][k % 3] }));
const FIR_LIGHTS = Array.from({ length: 31 }, (_, i) => ({ x: 12 + i * 40, d: (i % 5) * 0.4 }));

function FirGarland({ className, fit }: { className: string; fit: "slice" | "meet" }) {
  return (
    <svg aria-hidden viewBox={`0 0 ${W} 150`} preserveAspectRatio={`xMidYMin ${fit}`} className={`pointer-events-none ${className}`}>
      {FIR_BALLS.map((b) => {
        const top = swagY(b.x, 88) + 4;
        return (
          <g key={b.x}>
            <line x1={b.x} y1={top} x2={b.x} y2={top + b.len} stroke="#C9A23F" strokeWidth="1.4" />
            <rect x={b.x - 4} y={top + b.len - 3} width="8" height="6" rx="1.5" fill="#E9C46A" />
            <circle cx={b.x} cy={top + b.len + b.r} r={b.r} style={{ fill: b.c }} />
            <circle cx={b.x - b.r / 3} cy={top + b.len + b.r * 0.6} r={b.r / 3.2} fill="#fff" opacity=".5" />
          </g>
        );
      })}
      {NEEDLES.map((n) => (
        <path key={n.c} d={n.d} stroke={n.c} strokeWidth="2.2" strokeLinecap="round" />
      ))}
      {FIR_LIGHTS.map((l, i) => {
        const y = swagY(l.x, 88) + 6 + (i % 2 ? 5 : -3);
        return (
          <g key={i}>
            <circle className="noel-twinkle" style={{ animationDelay: `${l.d}s` }} cx={l.x} cy={y} r="9" fill="#FFD25A" opacity=".28" />
            <circle cx={l.x} cy={y} r="3.6" fill="#FFE08A" />
          </g>
        );
      })}
      {Array.from({ length: SWAGS + 1 }, (_, i) => (
        <g key={i} transform={`translate(${i * SW} 16)`}>
          <path d="M0 0c-7-11-22-12-22-4s15 7 22 4Zm0 0c7-11 22-12 22-4s-15 7-22 4Z" fill="#E9A21F" />
          <path d="M-2 2l-9 22 6-3 3 6 3-25zm4 0l9 22-6-3-3 6-3-25z" fill="#C77D16" />
          <circle r="4.5" fill="#FFD25A" />
        </g>
      ))}
    </svg>
  );
}

const STRING_PATH = Array.from({ length: W / 10 + 1 }, (_, i) => `${i ? "L" : "M"}${i * 10} ${r1(swagY(i * 10, 60) + 4)}`).join("");
const STARS = [100, 310, 520, 720, 930, 1130].map((x, k) => ({ x, len: [40, 30, 46, 34, 42, 30][k], r: k % 2 ? 10 : 13 }));

function LightsGarland({ className, fit }: { className: string; fit: "slice" | "meet" }) {
  return (
    <svg aria-hidden viewBox={`0 0 ${W} 150`} preserveAspectRatio={`xMidYMin ${fit}`} className={`pointer-events-none ${className}`}>
      <path d={STRING_PATH} fill="none" stroke="#F3D27A" strokeWidth="1.3" opacity=".7" />
      {STARS.map((s) => {
        const top = swagY(s.x, 60) + 4;
        return (
          <g key={s.x}>
            <line x1={s.x} y1={top} x2={s.x} y2={top + s.len} stroke="#F3D27A" strokeWidth="1.2" />
            <path
              className="noel-twinkle"
              transform={`translate(${s.x} ${top + s.len + s.r}) scale(${r1(s.r / 12)})`}
              d="M0-12 3.5-4 12-3.7 5.3 1.8 7.6 10 0 5.3-7.6 10-5.3 1.8-12-3.7-3.5-4Z"
              fill="#FFD25A" stroke="#E9A21F" strokeWidth="1.2"
            />
          </g>
        );
      })}
      {FIR_LIGHTS.map((l, i) => {
        const y = r1(swagY(l.x, 60) + 4 + (i % 2 ? 5 : -3));
        return (
          <g key={i}>
            <circle className="noel-twinkle" style={{ animationDelay: `${l.d}s` }} cx={l.x} cy={y} r="9" fill="#FFE7A3" opacity=".3" />
            <circle cx={l.x} cy={y} r="3.6" fill="#FFF4CC" />
          </g>
        );
      })}
    </svg>
  );
}
