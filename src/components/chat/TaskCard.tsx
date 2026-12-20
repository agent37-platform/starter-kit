"use client";

import { useState } from "react";
import { Check, CircleAlert, CircleDashed, Eye, FileText, ListTodo, Loader2, X } from "lucide-react";
import type { TaskState } from "@/lib/kanban-notice";
import { turnDocs } from "@/lib/drive-links";
import { cn } from "@/lib/utils";
import { useExpertsIfAny } from "@/components/experts/ExpertsProvider";
import { ExpertAvatar } from "@/components/experts/ExpertAvatar";
import { FilePreview } from "@/components/files/FilePreview";
import type { FileEntry } from "@/components/files/types";
import { useChatContext } from "./ChatProvider";
import { useLiveTask } from "./TaskStates";

// A task handed over to an Expert, as one card: what, who, where it stands (Leslie, 04/12: the raw task sheet
// « # Kanban task … status running, workspace … » read like a half-built notification). Same card for the task
// sheet an Expert pasted and for the engine's « the task changed state » turn.
// Leslie, 20/12 (option B): the Expert's face and name, then the steps one under the other with their time, the
// result on the last one and « Ouvrir le livrable » when it names a file. The card follows where the task stands
// now (TaskStates), not the copy in the message (« En cours » forever).

const STATES: Record<TaskState, { label: string; pill: string; Icon: typeof Check }> = {
  todo: { label: "À faire", pill: "bg-soft text-ink-2", Icon: CircleDashed },
  running: { label: "En cours", pill: "bg-tint text-brand-ink", Icon: Loader2 },
  review: { label: "À relire", pill: "bg-tint-2 text-brand-ink", Icon: Eye },
  blocked: { label: "Bloquée", pill: "bg-coral-pale text-coral-ink", Icon: CircleAlert },
  done: { label: "Terminée", pill: "bg-ok-pale text-ok", Icon: Check },
  failed: { label: "Pas terminée", pill: "bg-ko-pale text-ko", Icon: X },
};

// « ven. 11 déc., 15:40 », Abidjan's time (UTC all year).
const when = (at: number | null) =>
  at ? new Date(at).toLocaleString("fr-FR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) : null;

type StepTone = "done" | "current" | "blocked" | "failed" | "next";

export function TaskCard({
  taskId,
  title,
  who,
  state,
  detail,
  headline,
  className,
}: {
  /** The task's id: the card follows where it stands now (TaskStates), not the copy in the message. */
  taskId?: string;
  title: string;
  who: string | null;
  state: TaskState;
  /** One line under the title: the brief, or the result the worker handed back. */
  detail?: string | null;
  /** The line above the title; « Tâche de … » by default. */
  headline?: string;
  /** Placement; centred in the thread by default. */
  className?: string;
}) {
  const live = useLiveTask(taskId);
  const experts = useExpertsIfAny();
  const { agentId } = useChatContext();
  const [open, setOpen] = useState<FileEntry | null>(null);
  if (live) state = live.state;
  // The result or the reason comes from the board; the brief the message carried is never shown raw (cut mid-sentence).
  const result = live?.detail ?? (state === "done" || state === "blocked" || state === "failed" ? (detail ?? null) : null);
  const expert = live?.assignee ? experts.find((e) => e.profileId === live.assignee) : undefined;
  const name = expert?.displayName ?? who;
  const s = STATES[state];
  const doc = result && (state === "done" || state === "review") ? turnDocs(result, [], [])[0] : undefined;
  // The file the result names opens from the button: its path is not repeated in the sentence.
  const said = doc && result ? result.replace(/\s*[:,(]?\s*(?:~\/|\/home\/node\/)?Livrables\/[^\s)]+\)?/g, "").trim() || null : result;

  const ended = state === "done" || state === "review" || state === "failed";
  const steps: { label: string; tone: StepTone; at: string | null; note?: string | null }[] = [
    { label: "Confiée", tone: "done", at: when(live?.created ?? null) },
    {
      label: state === "blocked" ? "Bloquée" : "En cours",
      tone: state === "todo" ? "next" : state === "blocked" ? "blocked" : ended ? "done" : "current",
      at: state === "running" && live?.started ? `Depuis ${when(live.started)}` : when(live?.started ?? null),
      note: state === "blocked" ? said : null,
    },
    {
      label: state === "failed" ? "Pas terminée" : state === "review" ? "Rendue pour relecture" : "Terminée",
      tone: state === "failed" ? "failed" : ended ? "done" : "next",
      at: ended ? when(live?.ended ?? null) : null,
      note: ended ? said : null,
    },
  ];

  return (
    <div className={cn("w-full max-w-md rounded-2xl border border-line bg-surface p-4 shadow-sm", className ?? "mx-auto")}>
      <div className="flex items-start gap-3">
        {expert ? (
          <ExpertAvatar expert={expert} size="sm" className="mt-0.5" />
        ) : (
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-tint text-brand-ink">
            <ListTodo className="size-[18px]" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          {/* The state beside who does it, so the title has the whole width (it was cut after two words on a phone). */}
          <div className="flex items-center justify-between gap-2">
            <p className="truncate text-xs text-ink-3">{headline ?? (name ? `Tâche de ${name}` : "Nouvelle tâche")}</p>
            <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold", s.pill)}>
              <s.Icon className={cn("size-3.5", state === "running" && "animate-spin [animation-duration:2.5s]")} />
              {s.label}
            </span>
          </div>
          <p className="mt-1 line-clamp-3 text-[15px] font-semibold leading-snug text-ink">{title}</p>
        </div>
      </div>

      <ol className="mt-3.5 space-y-0">
        {steps.map((step, i) => (
          <li key={step.label} className="relative flex gap-2.5 pb-3 last:pb-0">
            {i < steps.length - 1 && (
              <span aria-hidden className={cn("absolute left-[9px] top-5 bottom-0 w-0.5", step.tone === "done" ? "bg-ok" : "bg-soft-2")} />
            )}
            <span
              aria-hidden
              className={cn(
                "relative grid size-5 shrink-0 place-items-center rounded-full text-white",
                step.tone === "done" && "bg-ok",
                step.tone === "current" && "bg-brand",
                step.tone === "blocked" && "bg-coral",
                step.tone === "failed" && "bg-ko",
                step.tone === "next" && "bg-soft-2"
              )}
            >
              {step.tone === "done" && <Check className="size-3" strokeWidth={3} />}
              {step.tone === "blocked" && <CircleAlert className="size-3" />}
              {step.tone === "failed" && <X className="size-3" strokeWidth={3} />}
            </span>
            <div className="min-w-0 pt-px">
              <p className={cn("text-[13.5px] font-semibold leading-tight", step.tone === "next" ? "text-ink-3" : "text-ink")}>{step.label}</p>
              {(step.at || step.note) && (
                <p className="mt-0.5 line-clamp-3 text-xs text-ink-3">
                  {step.at}
                  {step.at && step.note ? " : " : ""}
                  {step.note}
                </p>
              )}
            </div>
          </li>
        ))}
      </ol>

      {doc && (
        <>
          <button
            type="button"
            onClick={() => setOpen({ name: doc.name, path: doc.path, type: "file", size: doc.size, modified: doc.modified ?? 0, hidden: false })}
            className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-full border border-line px-3.5 text-[13.5px] font-semibold text-ink hover:bg-soft"
          >
            <FileText className="size-4" />
            Ouvrir le livrable
          </button>
          <FilePreview agentId={agentId} entry={open} onClose={() => setOpen(null)} />
        </>
      )}
    </div>
  );
}
