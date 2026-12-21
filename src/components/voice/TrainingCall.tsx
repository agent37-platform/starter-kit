"use client";

import { useMemo } from "react";
import { Banknote, Check, CircleHelp, Crosshair, Ear, MessagesSquare, Mic, MicOff, PhoneOff, RotateCcw, Target, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { CallPhase } from "@/lib/call-turns";
import { DECORS, DIFFICULTY_LABEL, liveOf, type Criterion, type CriterionId, type Live, type TrainingChoice } from "@/lib/training";
import { inCallPhase } from "./CallDialog";
import type { Caption } from "./useVoiceCall";

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/**
 * L'appel d'entraînement (Leslie, 02/12) : le client en grand dans son décor, ses phrases en sous-titres, et à
 * droite ce que le membre fait de bien ou de moins bien, en direct. Le client est joué par l'Expert. À la fin,
 * le bilan reste à l'écran avec « Rejouer ».
 */
export function TrainingCall(p: {
  scenario: TrainingChoice;
  phase: CallPhase;
  muted: boolean;
  captions: Caption[];
  elapsed: number;
  /** Ms du décroché, pour dater les phrases. */
  answeredAt: number | null;
  reason: string | null;
  onMute: () => void;
  onHangUp: () => void;
  onReplay: () => void;
  onClose: () => void;
}) {
  const { persona } = p.scenario;
  const decor = DECORS[persona.decor];
  const inCall = inCallPhase(p.phase);
  const t0 = p.answeredAt ?? Date.now();
  const lines = useMemo(() => p.captions.map((c) => ({ who: c.who, text: c.text, at: Math.max(0, Math.round((c.at - t0) / 1000)) })), [p.captions, t0]);
  const live = useMemo(() => liveOf(lines, persona.objections, p.elapsed), [lines, persona.objections, p.elapsed]);
  const said = p.captions.filter((c) => c.who === "expert").at(-1)?.text ?? "";
  const speaking = p.phase === "speaking";
  const ended = p.phase === "ended" || p.phase === "unreachable";
  const status = p.phase === "connecting" ? "Ça sonne…" : p.phase === "reconnecting" ? "Reconnexion…" : p.muted ? "Micro coupé" : speaking ? `${persona.name} parle` : p.phase === "thinking" ? `${persona.name} réfléchit…` : "À vous";

  return (
    <div role="dialog" aria-modal="true" aria-label={`Entraînement avec ${persona.name}`} data-training-call="" className="fixed inset-0 z-50 grid bg-[#0f0b1d] lg:grid-cols-[1fr_420px]">
      <div className="relative min-h-0 overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={decor.src} alt="" className={cn(
            "absolute inset-0 size-full object-cover transition-[filter,transform] duration-[1800ms] ease-out motion-reduce:transition-none",
            speaking ? "scale-[1.045]" : "scale-100",
            p.phase === "listening" && "brightness-[.82]",
            (p.phase === "connecting" || ended) && "brightness-50 grayscale-[40%]"
          )} style={{ objectPosition: decor.focus }} />
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(10,6,20,.55)_0,rgba(10,6,20,0)_22%,rgba(10,6,20,0)_50%,rgba(10,6,20,.88)_100%)]" />

        <p className="absolute left-6 top-5 flex items-center gap-2 text-[14px] font-medium tabular-nums text-white/85 [text-shadow:0_1px_6px_rgba(0,0,0,.5)] max-sm:left-4 max-sm:top-3">
          {inCall && <i className={cn("size-[7px] rounded-full bg-white", p.phase !== "connecting" && "animate-pulse")} />}
          {inCall ? clock(p.elapsed) : `Terminé, ${clock(p.elapsed)}`}
          <span className="text-white/60">{p.scenario.label}</span>
        </p>

        <div className="absolute left-6 bottom-[200px] text-white max-sm:bottom-[330px] max-sm:left-4">
          <p className="flex items-center gap-2.5 font-display text-[30px] font-bold leading-tight max-sm:text-[24px]">
            {persona.name}
            {speaking && <Bars />}
          </p>
          <p className="text-[15px] text-white/85">{[persona.role, persona.place].filter(Boolean).join(", ")}</p>
        </div>

        <p aria-live="polite" className={cn("absolute bottom-[100px] left-1/2 w-[84%] -translate-x-1/2 text-center font-medium text-white [text-shadow:0_2px_12px_rgba(0,0,0,.6)] max-sm:bottom-[172px] max-sm:line-clamp-4 max-sm:w-[92%]", said ? "text-[22px] leading-snug max-sm:text-[16px]" : "text-[15px] text-white/70", ended && p.elapsed > 0 && "max-lg:hidden max-sm:hidden")}>
          {ended && p.elapsed > 0
            ? `${live.objections.filter((o) => o.state === "traitee").length} objection${live.objections.filter((o) => o.state === "traitee").length > 1 ? "s" : ""} traitée${live.objections.filter((o) => o.state === "traitee").length > 1 ? "s" : ""} sur ${live.objections.length}, score ${live.score} sur 100`
            : said
              ? `« ${said} »`
              : status}
        </p>

        {/* Téléphone : les trois chiffres et le dernier conseil au-dessus des boutons. */}
        <div className="absolute inset-x-3 top-14 flex gap-2 lg:hidden">
          <Small value={String(live.score)} label={live.trend ? `score ${live.trend > 0 ? "▲" : "▼"} ${Math.abs(live.trend)}` : "score"} />
          <Small value={`${live.objections.filter((o) => o.state === "traitee").length} / ${live.objections.length}`} label="objections" />
          <Small value={`${live.memberShare} %`} label="vous parlez" warn={live.memberShare > 65} />
        </div>
        {ended && p.elapsed > 0 ? (
          <ul className="absolute inset-x-3 bottom-[96px] flex flex-col gap-0.5 rounded-xl bg-white/95 px-3 py-2 lg:hidden">
            {live.criteria.map((c) => (
              <CriterionRow key={c.id} c={c} />
            ))}
          </ul>
        ) : live.tips.at(-1) && (
          <div className="absolute inset-x-3 bottom-[96px] rounded-xl bg-white/95 px-3 py-1.5 lg:hidden">
            <Tip tip={live.tips.at(-1)!} />
          </div>
        )}

        <div className="absolute bottom-6 left-1/2 flex -translate-x-1/2 gap-3">
          {inCall ? (
            <>
              <RoundButton onClick={p.onMute} label={p.muted ? "Réactiver le micro" : "Couper le micro"} pressed={p.muted} className={p.muted ? "bg-white text-ink" : undefined}>
                {p.muted ? <MicOff className="size-5" /> : <Mic className="size-5" />}
              </RoundButton>
              <button type="button" onClick={p.onHangUp} className="inline-flex h-[52px] items-center gap-2 rounded-full bg-[#d23c30] px-5 text-[15px] font-semibold text-white">
                <PhoneOff className="size-5" />
                Raccrocher
              </button>
            </>
          ) : (
            <>
              <button type="button" onClick={p.onClose} className="inline-flex h-[52px] items-center gap-2 rounded-full border border-white/25 bg-white/15 px-5 text-[15px] font-semibold text-white backdrop-blur">
                <X className="size-5" />
                Fermer
              </button>
              <button type="button" onClick={p.onReplay} className="inline-flex h-[52px] items-center gap-2 rounded-full bg-white px-5 text-[15px] font-semibold text-brand-ink">
                <RotateCcw className="size-5" />
                Rejouer
              </button>
            </>
          )}
        </div>
      </div>

      <aside className="flex min-h-0 flex-col gap-3 overflow-y-auto bg-surface px-5 py-5 max-lg:hidden">
        {p.phase === "unreachable" && p.reason && <p className="text-[14px] text-ko">{p.reason}</p>}
        {p.scenario.goal && (
          <Card title="Votre objectif">
            <p className="flex items-start gap-2 text-[15px] font-semibold leading-snug text-ink">
              <Target className="mt-0.5 size-4 shrink-0 text-brand-ink" />
              {p.scenario.goal}
            </p>
            <p className="mt-1 pl-6 text-[12.5px] text-ink-3">
              {p.scenario.label}, niveau {DIFFICULTY_LABEL[p.scenario.difficulty].toLowerCase()}
            </p>
          </Card>
        )}
        <Card title={ended ? "Bilan" : "Votre score"}>
          <Score live={live} ended={ended} />
          <ul className="mt-2.5 flex flex-col gap-1 border-t border-line pt-2">
            {live.criteria.map((c) => (
              <CriterionRow key={c.id} c={c} />
            ))}
          </ul>
        </Card>
        <Card title="Ses objections">
          {live.objections.length === 0 ? (
            <p className="text-[13.5px] text-ink-3">Aucune objection prévue.</p>
          ) : (
            live.objections.map((o) => (
              <div key={o.text} className={cn("flex items-start gap-2 py-1 text-[14px] leading-snug", o.state === "attente" && "text-ink-3", o.state === "maintenant" && "font-semibold")}>
                <span className="mt-[3px] grid size-4 shrink-0 place-items-center">
                  {o.state === "traitee" ? <Check className="size-4 text-ok" /> : <i className={cn("size-1.5 rounded-full", o.state === "maintenant" ? "bg-ink" : "bg-line")} />}
                </span>
                <span className="min-w-0 flex-1">« {o.text} »</span>
                {o.state === "maintenant" && <small className="shrink-0 text-[12px] font-normal text-ink-3">{ended ? "à retravailler" : "en cours"}</small>}
              </div>
            ))
          )}
        </Card>
        <Card title={`Qui est ${persona.name}`}>
          <p className="text-[13.5px] leading-snug text-ink-2">{[persona.role, persona.place].filter(Boolean).join(", ")}</p>
          {persona.traits.length > 0 && <p className="mt-1 text-[13.5px] leading-snug text-ink-2">{persona.traits.join(", ")}</p>}
          {persona.about && <p className="mt-1.5 text-[13.5px] leading-snug text-ink">{persona.about}</p>}
        </Card>
        {live.tips.length > 0 && (
          <Card title="Conseils">
            {live.tips.slice(-3).map((t) => (
              <Tip key={`${t.at}-${t.text}`} tip={t} />
            ))}
          </Card>
        )}
        {lines.length > 0 && (
          <Card title="L’échange">
            <ol className="flex flex-col gap-1.5">
              {lines.slice(-4).map((l, i) => (
                <li key={`${l.at}-${i}`} className="text-[13px] leading-snug">
                  <b className="font-semibold text-ink">{l.who === "member" ? "Vous" : persona.name}</b>
                  <span className="text-ink-2"> {l.text}</span>
                </li>
              ))}
            </ol>
          </Card>
        )}
      </aside>
    </div>
  );
}

function Score({ live, ended }: { live: Live; ended: boolean }) {
  return (
    <div className="flex items-center gap-4">
      <div className="grid size-[84px] shrink-0 place-items-center rounded-full" style={{ background: `conic-gradient(var(--brand) 0 ${live.score}%, var(--tint) ${live.score}% 100%)` }}>
        <div className="grid size-[66px] place-items-center rounded-full bg-surface text-center">
          <div>
            <b className="block font-display text-[26px] leading-none text-ink">{live.score}</b>
            <span className="text-[11px] text-ink-3">sur 100</span>
          </div>
        </div>
      </div>
      <p className="text-[13.5px] leading-snug text-ink-2">
        {live.objections.filter((o) => o.state === "traitee").length} objection{live.objections.filter((o) => o.state === "traitee").length > 1 ? "s" : ""} traitée{live.objections.filter((o) => o.state === "traitee").length > 1 ? "s" : ""} sur {live.objections.length}
        {!ended && live.trend !== 0 && <span className="block text-ink-3">{`${live.trend > 0 ? "+" : ""}${live.trend}`} sur la dernière minute</span>}
      </p>
    </div>
  );
}

function Tip({ tip }: { tip: Live["tips"][number] }) {
  return (
    <p className="flex items-start gap-2.5 py-1 text-[13.5px] leading-snug text-ink">
      <time className="w-9 shrink-0 pt-px text-[12px] tabular-nums text-ink-3">{clock(tip.at)}</time>
      <span>{tip.text}</span>
    </p>
  );
}

const CRITERION_ICON: Record<CriterionId, typeof Ear> = { objections: MessagesSquare, pieges: Crosshair, ecoute: Ear, questions: CircleHelp, prix: Banknote };
const CRITERION_LOOK: Record<Criterion["state"], { icon: string; text: string; word: string }> = {
  ok: { icon: "bg-ok-pale text-ok", text: "text-ok", word: "Réussi" },
  travail: { icon: "bg-[#FDEBDD] text-[#C2560F]", text: "text-[#C2560F]", word: "À travailler" },
  attente: { icon: "bg-tint text-ink-3", text: "text-ink-3", word: "" },
};

/** Un critère du bilan : son icône teintée de son état (vert réussi, orange à travailler, gris pas encore joué). */
function CriterionRow({ c }: { c: Criterion }) {
  const Icon = CRITERION_ICON[c.id];
  const look = CRITERION_LOOK[c.state];
  return (
    <li data-criterion={c.id} data-state={c.state} className="flex items-center gap-2.5 py-0.5">
      <span className={cn("grid size-7 shrink-0 place-items-center rounded-lg", look.icon)}>
        <Icon className="size-[15px]" />
      </span>
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block text-[13.5px] font-semibold text-ink">{c.label}</span>
        <span className="block text-[12px] text-ink-3">{c.detail}</span>
      </span>
      {look.word && <span className={cn("shrink-0 text-[12px] font-semibold", look.text)}>{look.word}</span>}
    </li>
  );
}

function Card({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-line px-3.5 py-3">
      {title && <p className="mb-1 text-[12px] font-bold uppercase tracking-[0.06em] text-ink-3">{title}</p>}
      {children}
    </div>
  );
}

function Small({ value, label, warn }: { value: string; label: string; warn?: boolean }) {
  return (
    <div className="flex-1 rounded-xl bg-white/95 px-2 py-1.5 text-center">
      <b className={cn("block font-display text-[19px] leading-tight", warn ? "text-ink" : "text-brand-ink")}>{value}</b>
      <span className="text-[11px] text-ink-2">{label}</span>
    </div>
  );
}

function RoundButton({ onClick, label, pressed, className, children }: { onClick: () => void; label: string; pressed?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} aria-pressed={pressed} className={cn("grid size-[52px] place-items-center rounded-full border border-white/20 bg-white/15 text-white backdrop-blur", className)}>
      {children}
    </button>
  );
}

function Bars() {
  return (
    <span aria-hidden className="flex h-[18px] items-end gap-[3px]">
      {[8, 16, 11, 18, 7].map((h, i) => (
        <i key={i} className="call-breathe w-1 rounded-sm bg-[#C5C4FF]" style={{ height: h, animationDelay: `${i * 120}ms` }} />
      ))}
    </span>
  );
}
