"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { aboutRoutine } from "@/lib/routine-about";
import { frequencyLabel, frTime, isUpkeep, type Routine } from "@/lib/routines";
import { dayPart, isFrequent, occurrences, weekLabel, weekRows, weekStart, type WeekRow } from "@/lib/routine-week";
import { renamed } from "@/lib/expert-renames";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ExpertImage } from "./ExpertImage";

// The week of the routines: one row per routine, its days joined in one bar, with the Expert's face and what the
// routine does. On a phone, one day at a time.

export interface WeekExpert {
  key: string;
  name: string;
  /** A `--chart-N` colour, the same everywhere the Expert is drawn here. */
  color: string;
  /** The catalogue's picture, served small once per Expert; the initial on the colour without it. */
  photo?: string | null;
  routines: Routine[];
}

/** The Expert's small picture, ringed with its colour. */
export function Face({ expert, size = 32 }: { expert: Pick<WeekExpert, "name" | "color" | "photo">; size?: number }) {
  return (
    <span
      className="relative inline-grid shrink-0 place-items-center overflow-hidden rounded-full text-[11px] font-semibold text-white"
      style={{ width: size, height: size, background: expert.color, boxShadow: `0 0 0 2px ${expert.color}` }}
      aria-hidden
    >
      {expert.name.slice(0, 1)}
      {expert.photo && <ExpertImage src={expert.photo} size={size > 40 ? 96 : 48} className="absolute inset-0 size-full object-cover object-[50%_20%]" />}
    </span>
  );
}

const DAY_MS = 86_400_000;
const DAYS = ["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."];
const COLS = "grid grid-cols-[4.5rem_repeat(7,minmax(0,1fr))]";
const hhmm = (minute: number) => frTime(`${Math.floor(minute / 60)}:${minute % 60}`);
const longDay = (at: number) => {
  const s = new Date(at).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  return s[0].toUpperCase() + s.slice(1);
};

type Run = { expert: WeekExpert; routine: Routine };

/** One routine on its days; a single narrow day stacks the face above the text. */
function Block({ run, narrow, style, onOpen }: { run: Run; narrow?: boolean; style?: React.CSSProperties; onOpen: () => void }) {
  const { expert, routine } = run;
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        "m-[3px] flex min-w-0 rounded-xl px-3 py-2 text-left leading-snug transition hover:brightness-[0.97]",
        narrow ? "flex-col items-start gap-1.5 !px-2" : "items-center gap-3",
        !routine.enabled && "border border-dashed"
      )}
      style={{
        ...style,
        ...(routine.enabled ? { background: `color-mix(in srgb, ${expert.color} 16%, var(--card))` } : { borderColor: expert.color }),
      }}
    >
      <Face expert={expert} size={narrow ? 26 : 32} />
      <span className="min-w-0 max-w-full">
        <span className={cn("block break-words text-[13.5px] font-semibold", routine.enabled ? "text-ink" : "text-ink-2")}>
          {renamed(routine.name)}
          {!routine.enabled && <span className="ml-1.5 inline-block whitespace-nowrap rounded-full border border-line px-2 text-[11.5px] font-normal">En pause</span>}
        </span>
        <span className={cn("mt-0.5 break-words text-[12.5px] leading-snug text-ink-2", narrow ? "line-clamp-3 hyphens-auto" : "block")}>{renamed(aboutRoutine(routine))}</span>
        <span className="sr-only">{expert.name}</span>
      </span>
    </button>
  );
}

export function RoutinesWeek({ experts, onOpen }: { experts: WeekExpert[]; onOpen: (expert: WeekExpert, routine: Routine) => void }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(t);
  }, []);
  const [monday, setMonday] = useState(() => weekStart(Date.now()));
  const today = Math.floor((now - monday) / DAY_MS);
  // The day a phone shows.
  const [day, setDay] = useState(() => Math.floor((Date.now() - weekStart(Date.now())) / DAY_MS));

  const { rows, frequent } = useMemo(() => {
    const runs: { item: Run; day: number; minute: number }[] = [];
    const frequent: Run[] = [];
    for (const expert of experts)
      for (const routine of expert.routines) {
        // Upkeep (memory, tidying) is not the member's work: it stays in the list.
        if (routine.suggested || isUpkeep(routine)) continue;
        const item = { expert, routine };
        if (isFrequent(routine.schedule)) frequent.push(item);
        else for (const o of occurrences(routine.schedule, monday)) runs.push({ item, ...o });
      }
    return { rows: weekRows(runs), frequent };
  }, [experts, monday]);

  const shown = new Set([...rows.map((r) => r.item.expert.key), ...frequent.map((f) => f.expert.key)]);
  const dayRows = rows.filter((r) => r.spans.some(([a, z]) => day >= a && day <= z));

  function toToday() {
    const at = Date.now();
    setMonday(weekStart(at));
    setDay(Math.floor((at - weekStart(at)) / DAY_MS));
  }

  /** The rows under Matin, Après-midi, Soir; an hour is written once. */
  const sections = (list: WeekRow<Run>[], render: (row: WeekRow<Run>, hour: string) => React.ReactNode) =>
    (["Matin", "Après-midi", "Soir"] as const).map((part) => {
      const mine = list.filter((r) => dayPart(r.minute) === part);
      if (!mine.length) return null;
      return (
        <div key={part} className="border-t border-line pb-2">
          <p className="pb-1 pt-3 text-[13px] font-semibold text-ink-2">{part}</p>
          {mine.map((r, i) => render(r, i > 0 && mine[i - 1].minute === r.minute ? "" : hhmm(r.minute)))}
        </div>
      );
    });
  const rowKey = (r: WeekRow<Run>) => `${r.item.expert.key}:${r.item.routine.id}:${r.minute}`;
  const open = (run: Run) => () => onOpen(run.expert, run.routine);

  const dayHead = (d: string, i: number) => (
    <>
      <span className={cn("text-[12px] font-medium", i === today ? "text-brand-ink" : "text-ink-3")}>{d}</span>
      <span className="text-[15px] font-semibold">{new Date(monday + i * DAY_MS).getUTCDate()}</span>
    </>
  );

  return (
    <section className="mt-5 rounded-[22px] border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" onClick={toToday}>
          Aujourd’hui
        </Button>
        <button type="button" aria-label="Semaine précédente" onClick={() => setMonday((m) => m - 7 * DAY_MS)} className="grid size-11 place-items-center rounded-full text-ink-2 hover:bg-soft lg:size-9">
          <ChevronLeft className="size-5" />
        </button>
        <button type="button" aria-label="Semaine suivante" onClick={() => setMonday((m) => m + 7 * DAY_MS)} className="grid size-11 place-items-center rounded-full text-ink-2 hover:bg-soft lg:size-9">
          <ChevronRight className="size-5" />
        </button>
        <p className="text-[15px] font-semibold text-ink">{weekLabel(monday)}</p>
        {experts.length > 1 && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 lg:ml-auto">
            {experts.filter((e) => shown.has(e.key)).map((e) => (
              <span key={e.key} className="flex items-center gap-2 text-[13px] text-ink-2">
                <Face expert={e} size={24} />
                {e.name}
              </span>
            ))}
          </div>
        )}
      </div>

      {frequent.length > 0 && (
        <div className="mt-4 rounded-2xl bg-soft px-2 py-3">
          <p className="px-2 text-[13px] font-semibold text-ink-2">En continu</p>
          <div className="mt-1 grid gap-x-4 lg:grid-cols-2">
            {frequent.map((run) => (
              <button
                key={`${run.expert.key}:${run.routine.id}`}
                type="button"
                onClick={open(run)}
                className={cn("flex min-w-0 items-center gap-3 rounded-xl px-2 py-2 text-left leading-snug hover:bg-soft-2", !run.routine.enabled && "opacity-70")}
              >
                <Face expert={run.expert} />
                <span className="min-w-0">
                  <span className="block break-words text-[13.5px] font-semibold text-ink">{renamed(run.routine.name)}</span>
                  <span className="mt-0.5 block text-[12.5px] text-ink-2">{renamed(aboutRoutine(run.routine))}</span>
                  <span className="mt-0.5 block text-[12.5px] font-medium text-ink-2">
                    {run.routine.enabled ? frequencyLabel(run.routine.schedule) : "En pause"}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* The whole week */}
      <div className="mt-4 hidden lg:block">
        <div className={cn(COLS, "pb-2")}>
          <span />
          {DAYS.map((d, i) => (
            <div key={d} className="flex flex-col items-center gap-0.5">
              <span className={cn("text-[12px] font-medium", i === today ? "text-brand-ink" : "text-ink-3")}>{d}</span>
              <span className={cn("grid size-8 place-items-center rounded-full text-[15px] font-semibold", i === today ? "bg-brand text-white" : "text-ink")}>
                {new Date(monday + i * DAY_MS).getUTCDate()}
              </span>
            </div>
          ))}
        </div>
        {sections(rows, (r, hour) => (
          <div key={rowKey(r)} className={COLS}>
            <span className="pt-3.5 text-[13px] text-ink-2">{hour}</span>
            {r.spans.map(([a, z]) => (
              <Block key={a} run={r.item} narrow={a === z} onOpen={open(r.item)} style={{ gridRow: 1, gridColumn: `${a + 2} / ${z + 3}` }} />
            ))}
          </div>
        ))}
      </div>

      {/* One day at a time */}
      <div className="mt-4 lg:hidden">
        <div className="grid grid-cols-7" role="group" aria-label="Jour affiché">
          {DAYS.map((d, i) => (
            <button
              key={d}
              type="button"
              aria-pressed={i === day}
              onClick={() => setDay(i)}
              className={cn("flex min-h-14 flex-col items-center justify-center rounded-xl", i === day ? "bg-tint text-brand-ink" : "text-ink")}
            >
              {dayHead(d, i)}
            </button>
          ))}
        </div>
        <p className="pb-3 pt-4 text-[15px] font-semibold text-ink">{longDay(monday + day * DAY_MS)}</p>
        {sections(dayRows, (r, hour) => (
          <div key={rowKey(r)} className="grid grid-cols-[3.75rem_1fr]">
            <span className="pt-3.5 text-[13px] text-ink-2">{hour}</span>
            <Block run={r.item} onOpen={open(r.item)} />
          </div>
        ))}
        {dayRows.length === 0 && rows.length > 0 && <p className="border-t border-line py-4 text-sm text-ink-3">Rien de prévu ce jour-là.</p>}
      </div>
      {rows.length === 0 && frequent.length === 0 && <p className="mt-3 text-center text-sm text-ink-3">Aucune routine cette semaine.</p>}
    </section>
  );
}
