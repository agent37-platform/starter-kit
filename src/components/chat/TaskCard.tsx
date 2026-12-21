"use client";

import { Check, CircleAlert, CircleDashed, Eye, ListTodo, Loader2, X } from "lucide-react";
import type { TaskState } from "@/lib/kanban-notice";
import { cn } from "@/lib/utils";

// A task handed over to an Expert, as one card: what, who, where it stands (Leslie, 04/12: the raw task sheet
// « # Kanban task … status running, workspace … » read like a half-built notification). Same card for the task
// sheet an Expert pasted and for the engine's « the task changed state » turn.

const STATES: Record<TaskState, { label: string; pill: string; Icon: typeof Check; step: number }> = {
  todo: { label: "À faire", pill: "bg-soft text-ink-2", Icon: CircleDashed, step: 1 },
  running: { label: "En cours", pill: "bg-tint text-brand-ink", Icon: Loader2, step: 2 },
  review: { label: "À relire", pill: "bg-tint-2 text-brand-ink", Icon: Eye, step: 2 },
  blocked: { label: "Bloquée", pill: "bg-coral-pale text-coral-ink", Icon: CircleAlert, step: 2 },
  done: { label: "Terminée", pill: "bg-ok-pale text-ok", Icon: Check, step: 3 },
  failed: { label: "Pas terminée", pill: "bg-ko-pale text-ko", Icon: X, step: 3 },
};

const STEPS = ["Confiée", "En cours", "Terminée"];

export function TaskCard({
  title,
  who,
  state,
  detail,
  headline,
  className,
}: {
  title: string;
  who: string | null;
  state: TaskState;
  /** One line under the title: the brief, or the result the worker handed back. */
  detail?: string | null;
  /** The line above the title (« Alma a terminé une tâche »); « Tâche confiée à … » by default. */
  headline?: string;
  /** Placement; centred in the thread by default. */
  className?: string;
}) {
  const s = STATES[state];
  const bar = state === "blocked" ? "bg-coral" : state === "failed" ? "bg-ko" : state === "done" ? "bg-ok" : "bg-brand";
  return (
    <div className={cn("w-full max-w-md rounded-2xl border border-line bg-surface p-4 shadow-sm", className ?? "mx-auto")}>
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-tint text-brand-ink">
          <ListTodo className="size-[18px]" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs text-ink-3">{headline ?? (who ? `Tâche confiée à ${who}` : "Nouvelle tâche")}</p>
          <p className="line-clamp-2 text-[15px] font-semibold leading-snug text-ink">{title}</p>
        </div>
        <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold", s.pill)}>
          <s.Icon className={cn("size-3.5", state === "running" && "animate-spin [animation-duration:2.5s]")} />
          {s.label}
        </span>
      </div>
      {detail && <p className="mt-3 line-clamp-2 text-sm text-ink-2">{detail}</p>}
      <div className="mt-3.5 flex gap-1.5" aria-hidden>
        {STEPS.map((step, i) => (
          <div key={step} className="flex-1">
            <div className={cn("h-1 rounded-full", i < s.step ? bar : "bg-soft-2")} />
            <p className={cn("mt-1 text-[11px]", i < s.step ? "text-ink-2" : "text-ink-3")}>
              {i === 2 && state === "failed" ? "Pas terminée" : i === 1 && (state === "blocked" || state === "review") ? s.label : step}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
