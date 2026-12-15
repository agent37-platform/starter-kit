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
    <div className="relative min-h-full shrink-0 overflow-hidden">
      <style>{FESTIVE_CSS}</style>
      <Snow tint="#C9A23F" scope="absolute" />
      <PineGarland className="relative z-0 block h-[96px] w-full sm:hidden" fit="slice" />
      <PineGarland className="relative z-0 hidden h-auto w-full sm:block" fit="meet" />
      <div className="relative z-10 mx-auto w-full max-w-[960px] px-4 pb-16 pt-2 sm:px-8 sm:pt-0">
        <h1 className="flex flex-col items-center justify-center gap-1 text-center font-display text-[30px] font-bold leading-tight tracking-tight text-ink sm:flex-row sm:gap-3 sm:text-[42px]">
          <Tree />
          <span>{hello ? `Joyeuses fêtes, ${hello}` : "Joyeuses fêtes"}</span>
        </h1>
        <p className="mt-2 text-center text-[15px] text-ink-2">Vos Experts ont chacun un cadeau pour vous.</p>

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
    <section className="relative flex flex-col overflow-hidden rounded-[22px] border border-[#E8C766]/50 bg-surface p-4 shadow-[0_14px_34px_-22px_rgb(48_22_103_/_0.45)]">
      <Ribbon />
      <div className="flex items-center gap-3 pr-8">
        <span className="shrink-0 rounded-full ring-2 ring-[#E8C766] ring-offset-2 ring-offset-surface">
          <ExpertAvatar expert={expert} size="lg" />
        </span>
        <div className="min-w-0">
          <p className="truncate font-display text-[19px] font-bold leading-tight text-ink">{expert.displayName}</p>
          {subtitle && <p className="truncate text-[13.5px] text-ink-3">{subtitle}</p>}
        </div>
      </div>
      {card && (
        <p className="mt-3 flex items-start gap-2 rounded-2xl bg-[#FBF3DA] px-3 py-2.5 text-[14.5px] font-semibold text-[#5A4310] dark:bg-[#E8C766]/15 dark:text-[#F3E3AE]">
          <Gift className="mt-0.5 size-4 shrink-0 text-[#B8892A] dark:text-[#E8C766]" aria-hidden />
          <span>
            <span className="block text-[11.5px] font-bold uppercase tracking-wide text-[#B8892A] dark:text-[#E8C766]">Votre cadeau</span>
            {card.gift}
          </span>
        </p>
      )}
      <div className="mt-auto flex gap-2 pt-4">
        {callee && <CallButton expert={callee} className="h-11 flex-1 rounded-full bg-brand text-[14.5px] text-on-brand hover:bg-brand/90" />}
        <Link
          href={agentTabPath(expert.agentId, "chat", expert.profileId)}
          className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-full border border-line bg-surface text-[14.5px] font-semibold text-ink hover:bg-soft"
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

// La guirlande de sapin en haut de l'accueil (Leslie, 15/12 : « plus festif ») : branches vertes en festons,
// nœuds rouges, petites lumières qui scintillent et boules suspendues, d'un bord à l'autre.
const SWAGS = 4;
const W = 1200;
const LIGHTS = ["#F3C94B", "#E5484D", "#FFFFFF", "#7BC47F"];
const BALLS: { x: number; len: number; r: number; c: string }[] = [
  { x: 150, len: 34, r: 13, c: "#C8323C" },
  { x: 225, len: 18, r: 9, c: "#E8C766" },
  { x: 450, len: 40, r: 14, c: "#E8C766" },
  { x: 525, len: 22, r: 10, c: "#2F8F5B" },
  { x: 750, len: 30, r: 13, c: "#C8323C" },
  { x: 825, len: 16, r: 9, c: "#E8C766" },
  { x: 1050, len: 38, r: 14, c: "#2F8F5B" },
  { x: 975, len: 20, r: 10, c: "#C8323C" },
];

function swagY(x: number): number {
  const w = W / SWAGS;
  const t = (x % w) / w;
  return 18 + 44 * 4 * t * (1 - t);
}

function PineGarland({ className, fit }: { className: string; fit: "slice" | "meet" }) {
  const w = W / SWAGS;
  const path = Array.from({ length: SWAGS }, (_, i) => `M${i * w} 18 Q${i * w + w / 2} 106 ${(i + 1) * w} 18`).join(" ");
  const lights = Array.from({ length: 29 }, (_, i) => {
    const x = 20 + i * 40 + (i % 2 ? 6 : -6);
    return { x, y: swagY(x) + (i % 2 ? 9 : -9), c: LIGHTS[i % LIGHTS.length], d: (i % 5) * 0.45 };
  });
  return (
    <svg aria-hidden viewBox={`0 0 ${W} 150`} preserveAspectRatio={`xMidYMin ${fit}`} className={`pointer-events-none ${className}`}>
      {BALLS.map((b) => {
        const top = swagY(b.x) + 6;
        return (
          <g key={b.x}>
            <line x1={b.x} y1={top} x2={b.x} y2={top + b.len} stroke="#B8892A" strokeWidth="1.4" />
            <rect x={b.x - 3.5} y={top + b.len - 3} width="7" height="5" rx="1" fill="#C9A23F" />
            <circle cx={b.x} cy={top + b.len + b.r} r={b.r} fill={b.c} />
            <circle cx={b.x - b.r / 3} cy={top + b.len + b.r * 0.62} r={b.r / 3.2} fill="#fff" opacity=".45" />
          </g>
        );
      })}
      <path d={path} fill="none" stroke="#1E5E3D" strokeWidth="22" strokeLinecap="round" />
      <path d={path} fill="none" stroke="#2F8F5B" strokeWidth="14" strokeLinecap="round" strokeDasharray="3 5" />
      <path d={path} fill="none" stroke="#5DB57E" strokeWidth="6" strokeLinecap="round" strokeDasharray="2 9" />
      {lights.map((l, i) => (
        <circle key={i} className="noel-twinkle" style={{ animationDelay: `${l.d}s` }} cx={l.x} cy={l.y} r="4.2" fill={l.c} />
      ))}
      {Array.from({ length: SWAGS + 1 }, (_, i) => (
        <g key={i} transform={`translate(${i * w} 16)`}>
          <path d="M0 0c-6-10-20-12-20-4s14 7 20 4Zm0 0c6-10 20-12 20-4s-14 7-20 4Z" fill="#C8323C" />
          <path d="M-2 2l-9 20 6-3 3 6 3-23zm4 0l9 20-6-3-3 6-3-23z" fill="#A6262F" />
          <circle r="4" fill="#8E1F27" />
        </g>
      ))}
    </svg>
  );
}
