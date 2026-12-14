"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Pause } from "lucide-react";
import { frTime, isUpkeep, scheduleLabel, type Routine } from "@/lib/routines";
import { hoursShown, isFrequent, layoutWeek, occurrences, weekLabel, weekStart } from "@/lib/routine-week";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ExpertImage } from "./ExpertImage";

// The week of the routines, as a calendar shows it (Leslie, 13/12: « voir de semaine en semaine, voir aujourd'hui,
// comme Google »): one column per day, one block per run, coloured by Expert.

export interface WeekExpert {
  key: string;
  name: string;
  /** A `--chart-N` colour, the same everywhere the Expert is drawn here. */
  color: string;
  /** The catalogue's picture, served small (48 px) once per Expert; the initial on the colour without it. */
  photo?: string | null;
  routines: Routine[];
}

/** A light face: the same small picture everywhere on this view, ringed with the Expert's colour. */
function Face({ expert, size = 16 }: { expert: WeekExpert; size?: number }) {
  return (
    <span
      className="relative inline-grid shrink-0 place-items-center overflow-hidden rounded-full text-[9px] font-semibold text-white"
      style={{ width: size, height: size, background: expert.color, boxShadow: `0 0 0 1.5px ${expert.color}` }}
      aria-hidden
    >
      {expert.name.slice(0, 1)}
      {expert.photo && <ExpertImage src={expert.photo} size={48} className="absolute inset-0 size-full object-cover object-[50%_20%]" />}
    </span>
  );
}

const DAY_MS = 86_400_000;
const PX = 52; // one hour
const DAYS = ["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."];
const hhmm = (minute: number) => frTime(`${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`);

type Run = { expert: WeekExpert; routine: Routine };

export function RoutinesWeek({ experts, onOpen }: { experts: WeekExpert[]; onOpen: (expert: WeekExpert, routine: Routine) => void }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(t);
  }, []);
  const [monday, setMonday] = useState(() => weekStart(Date.now()));
  const [open, setOpen] = useState<{ run: Run; day: number; start: number } | null>(null);

  const { items, frequent } = useMemo(() => {
    const runs: { item: Run; day: number; minute: number }[] = [];
    const frequent: Run[] = [];
    for (const expert of experts)
      for (const routine of expert.routines) {
        // Upkeep (memory, tidying) is not the member's work: it stays in the list.
        if (routine.suggested || isUpkeep(routine)) continue;
        if (isFrequent(routine.schedule)) {
          frequent.push({ expert, routine });
          continue;
        }
        for (const o of occurrences(routine.schedule, monday)) runs.push({ item: { expert, routine }, ...o });
      }
    return { items: layoutWeek(runs), frequent };
  }, [experts, monday]);

  const [h0, h1] = hoursShown(items);
  const shownKeys = new Set([...items.map((i) => i.item.expert.key), ...frequent.map((f) => f.expert.key)]);
  // More than two runs at once: one block across the day names how many, and opens the list.
  const MAX_LANES = 2;
  const [crowd, setCrowd] = useState<{ day: number; start: number; runs: Run[] } | null>(null);
  // One card at a time, gone with the week it belongs to, and on Escape.
  useEffect(() => {
    setOpen(null);
    setCrowd(null);
  }, [monday]);
  useEffect(() => {
    if (!open && !crowd) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(null);
      setCrowd(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, crowd]);
  const today = Math.floor((now - monday) / DAY_MS);
  const nowMinute = Math.floor((now % DAY_MS) / 60_000);
  const many = experts.length > 1;

  return (
    <section className="mt-5 rounded-[22px] border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" onClick={() => setMonday(weekStart(Date.now()))}>
          Aujourd’hui
        </Button>
        <button type="button" aria-label="Semaine précédente" onClick={() => setMonday((m) => m - 7 * DAY_MS)} className="grid size-9 place-items-center rounded-full text-ink-2 hover:bg-soft">
          <ChevronLeft className="size-5" />
        </button>
        <button type="button" aria-label="Semaine suivante" onClick={() => setMonday((m) => m + 7 * DAY_MS)} className="grid size-9 place-items-center rounded-full text-ink-2 hover:bg-soft">
          <ChevronRight className="size-5" />
        </button>
        <p className="text-[15px] font-semibold text-ink">{weekLabel(monday)}</p>
        {many && (
          <div className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-1">
            {experts.filter((e) => shownKeys.has(e.key)).map((e) => (
              <span key={e.key} className="flex items-center gap-1.5 text-xs text-ink-2">
                <Face expert={e} size={20} />
                {e.name}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="mt-4 overflow-x-auto">
        <div className="min-w-[44rem]">
          {/* Day headers */}
          <div className="grid grid-cols-[3rem_repeat(7,minmax(0,1fr))] border-b border-line pb-2">
            <span />
            {DAYS.map((d, i) => {
              const date = new Date(monday + i * DAY_MS).getUTCDate();
              const isToday = i === today;
              return (
                <div key={d} className="flex flex-col items-center gap-0.5">
                  <span className={cn("text-[11px] font-semibold uppercase", isToday ? "text-brand-ink" : "text-ink-3")}>{d}</span>
                  <span className={cn("grid size-8 place-items-center rounded-full text-[15px] font-semibold", isToday ? "bg-brand text-white" : "text-ink")}>{date}</span>
                </div>
              );
            })}
          </div>

          {/* Routines that run all day long, every few minutes */}
          {frequent.length > 0 && (
            <div className="grid grid-cols-[3rem_1fr] items-start gap-y-1 border-b border-line py-1.5">
              <span className="pt-1 text-[10.5px] text-ink-3">Continu</span>
              <div className="flex flex-col gap-1">
                {frequent.map((run) => (
                  <button
                    key={`${run.expert.key}:${run.routine.id}`}
                    type="button"
                    onClick={() => onOpen(run.expert, run.routine)}
                    className={cn("truncate rounded-md px-2 py-1 text-left text-xs font-semibold text-ink", !run.routine.enabled && "opacity-60")}
                    style={{ background: `color-mix(in srgb, ${run.expert.color} 16%, transparent)`, borderLeft: `3px solid ${run.expert.color}` }}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Face expert={run.expert} />
                      {run.routine.name} <span className="font-normal text-ink-2">· {scheduleLabel(run.routine.schedule)}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* The grid */}
          <div className="relative grid grid-cols-[3rem_repeat(7,minmax(0,1fr))]" style={{ height: (h1 - h0) * PX }}>
            <div className="relative">
              {Array.from({ length: h1 - h0 }, (_, i) => (
                <span key={i} className="absolute right-2 -translate-y-1/2 text-[10.5px] text-ink-3" style={{ top: i * PX }}>
                  {i === 0 ? "" : `${h0 + i} h`}
                </span>
              ))}
            </div>
            {DAYS.map((d, day) => (
              <div key={d} className={cn("relative border-l border-line", day === today && "bg-brand/[0.035]")}>
                {Array.from({ length: h1 - h0 }, (_, i) => (
                  <span key={i} className="absolute inset-x-0 border-t border-line/70" style={{ top: i * PX }} />
                ))}
                {items
                  .filter((it) => it.day === day)
                  .filter((it) => it.lanes <= MAX_LANES || it.lane === 0)
                  .map((it) => {
                    const { expert, routine } = it.item;
                    if (it.lanes > MAX_LANES) {
                      const runs = items.filter((o) => o.day === day && o.start < it.end && o.end > it.start).map((o) => o.item);
                      const top = ((it.start - h0 * 60) / 60) * PX;
                      return (
                        <button
                          key={`plus:${it.start}`}
                          type="button"
                          onClick={() => {
                            setOpen(null);
                            setCrowd({ day, start: it.start, runs });
                          }}
                          className="absolute flex flex-col justify-center gap-1 overflow-hidden rounded-md border border-line bg-soft px-2 text-left hover:bg-soft-2"
                          style={{ top, height: Math.max(20, ((it.end - it.start) / 60) * PX - 2), left: 2, right: 2 }}
                        >
                          <span className="text-[12px] font-semibold text-ink">{runs.length} routines</span>
                          <span className="flex -space-x-1">
                            {[...new Map(runs.map((r) => [r.expert.key, r.expert])).values()].slice(0, 6).map((e) => (
                              <span key={e.key} className="rounded-full ring-2 ring-[var(--soft)]">
                                <Face expert={e} size={18} />
                              </span>
                            ))}
                          </span>
                        </button>
                      );
                    }
                    const top = ((it.start - h0 * 60) / 60) * PX;
                    const height = Math.max(20, ((it.end - it.start) / 60) * PX - 2);
                    const width = 100 / Math.min(it.lanes, MAX_LANES);
                    const short = height < 38;
                    return (
                      <button
                        key={`${expert.key}:${routine.id}:${it.start}`}
                        type="button"
                        onClick={() => {
                          setCrowd(null);
                          setOpen({ run: it.item, day, start: it.start });
                        }}
                        title={`${routine.name}, ${hhmm(it.start)}`}
                        className={cn(
                          "absolute overflow-hidden rounded-md px-1.5 py-0.5 text-left text-[11.5px] leading-tight text-ink transition hover:brightness-95",
                          !routine.enabled && "border border-dashed opacity-60"
                        )}
                        style={{
                          top,
                          height,
                          left: `calc(${it.lane * width}% + 2px)`,
                          width: `calc(${width}% - 4px)`,
                          background: `color-mix(in srgb, ${expert.color} 18%, var(--card))`,
                          borderLeft: `3px solid ${expert.color}`,
                          borderColor: routine.enabled ? undefined : expert.color,
                        }}
                      >
                        <span className={cn("block font-semibold", short ? "truncate" : "line-clamp-2")}>
                          {!routine.enabled && <Pause className="mr-0.5 inline size-3" />}
                          {routine.name}
                        </span>
                        {!short && (
                          <span className="flex min-w-0 items-center gap-1 text-ink-2">
                            {many && <Face expert={expert} size={14} />}
                            <span className="truncate">
                              {hhmm(it.start)}
                              {many && <span className="sr-only">, {expert.name}</span>}
                            </span>
                          </span>
                        )}
                      </button>
                    );
                  })}
                {day === today && nowMinute >= h0 * 60 && nowMinute <= h1 * 60 && (
                  <span className="pointer-events-none absolute inset-x-0 z-10 flex items-center" style={{ top: ((nowMinute - h0 * 60) / 60) * PX }}>
                    <span className="-ml-1 size-2 rounded-full bg-[var(--chart-9)]" />
                    <span className="h-0.5 flex-1 bg-[var(--chart-9)]" />
                  </span>
                )}
                {crowd && crowd.day === day && (
                  <div
                    className="absolute z-20 w-64 rounded-xl border bg-card p-2 text-left shadow-lg"
                    style={{ top: ((crowd.start - h0 * 60) / 60) * PX + 4, [day > 3 ? "right" : "left"]: "100%" }}
                  >
                    <p className="px-1.5 pb-1 text-xs font-semibold text-ink-3">{hhmm(crowd.start)}</p>
                    {crowd.runs.map((r) => (
                      <button
                        key={`${r.expert.key}:${r.routine.id}`}
                        type="button"
                        onClick={() => {
                          setCrowd(null);
                          onOpen(r.expert, r.routine);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1.5 text-left text-[13px] hover:bg-soft"
                      >
                        <Face expert={r.expert} size={18} />
                        <span className="min-w-0 flex-1 truncate font-medium text-ink">{r.routine.name}</span>
                        <span className="text-xs text-ink-3">{r.expert.name}</span>
                      </button>
                    ))}
                  </div>
                )}
                {open && open.day === day && (
                  <div
                    className="absolute z-20 w-60 rounded-xl border bg-card p-3 text-left shadow-lg"
                    style={{ top: ((open.start - h0 * 60) / 60) * PX + 4, [day > 3 ? "right" : "left"]: "100%" }}
                  >
                    <p className="text-sm font-semibold text-ink">{open.run.routine.name}</p>
                    <p className="mt-0.5 text-xs text-ink-2">
                      {open.run.expert.name} · {hhmm(open.start)} · {scheduleLabel(open.run.routine.schedule)}
                    </p>
                    {!open.run.routine.enabled && <p className="mt-1 text-xs text-ink-3">En pause</p>}
                    {open.run.routine.summary && <p className="mt-2 line-clamp-3 text-xs text-ink-2">{open.run.routine.summary}</p>}
                    <div className="mt-3 flex justify-end gap-2">
                      <Button variant="ghost" size="sm" onClick={() => setOpen(null)}>
                        Fermer
                      </Button>
                      <Button
                        size="sm"
                        onClick={() => {
                          setOpen(null);
                          onOpen(open.run.expert, open.run.routine);
                        }}
                      >
                        Ouvrir
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
      {items.length === 0 && frequent.length === 0 && <p className="mt-3 text-center text-sm text-ink-3">Aucune routine cette semaine.</p>}
    </section>
  );
}
