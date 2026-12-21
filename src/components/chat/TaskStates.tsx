"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { usePoll } from "@/components/usePoll";
import { apiFetch } from "@/lib/api";
import { kanbanNotice, kanbanTask, taskStateOf, type TaskState } from "@/lib/kanban-notice";
import { blockReason } from "@/lib/nuit";
import type { ChatMessage } from "./types";

// A task card showed the state copied into the message when the task was handed over, and never moved on
// (« En cours » for days, Leslie 20/12). The cards of a conversation now read where their tasks stand on the
// expert's board (`/api/agents/[id]/taches`, image I79), and a later « the task changed » turn in the same
// conversation moves the earlier card too.

export interface LiveTask {
  state: TaskState;
  /** What the expert handed back (done) or why it stopped (blocked), when the board says. */
  detail: string | null;
  /** The assignee's profile id (its face and name on the card). */
  assignee: string | null;
  /** When it was handed over, started, ended (ms), when known: the times of the card's steps. */
  created: number | null;
  started: number | null;
  ended: number | null;
}

const Ctx = createContext<Map<string, LiveTask>>(new Map());

/** Where the task stands now, when it is known; null otherwise (the card keeps its own copy). */
export function useLiveTask(taskId: string | null | undefined): LiveTask | null {
  const map = useContext(Ctx);
  return taskId ? (map.get(taskId) ?? null) : null;
}

const FINAL: TaskState[] = ["done", "failed"];
const POLL_MS = 60_000;
const line = (t: string | null | undefined) => (t ?? "").replace(/\s+/g, " ").trim().slice(0, 400) || null;

interface Seen {
  taskId: string;
  assignee: string | null;
  state: TaskState;
  detail: string | null;
  created: number | null;
  ended: number | null;
}

interface Board {
  state: TaskState;
  detail: string | null;
  created: number | null;
  started: number | null;
  ended: number | null;
}

// The board's dates are seconds (Hermes) or ms.
const ms = (s: number | null | undefined) => (s ? (s < 1e12 ? s * 1000 : s) : null);

/** Every task the conversation shows, with the newest state its own messages give. */
function tasksOf(messages: ChatMessage[]): Seen[] {
  const byId = new Map<string, Seen>();
  for (const m of messages) {
    const notice = m.role === "user" ? kanbanNotice(m.content ?? "") : null;
    const sheet = notice ? null : kanbanTask(m.content ?? "");
    const at = m.at ?? null;
    const t = notice
      ? { taskId: notice.taskId, assignee: notice.assignee, state: notice.state, detail: notice.result, created: null, ended: FINAL.includes(notice.state) || notice.state === "review" ? at : null }
      : sheet
        ? { taskId: sheet.taskId, assignee: sheet.assignee, state: sheet.state, detail: null, created: at, ended: null }
        : null;
    if (!t) continue;
    const before = byId.get(t.taskId);
    // A sheet pasted later can be an old copy: it never moves a card back from a state a notice gave.
    if (before && sheet && before.state !== "todo" && before.state !== "running") continue;
    byId.set(t.taskId, {
      ...t,
      assignee: t.assignee ?? before?.assignee ?? null,
      detail: t.detail ?? before?.detail ?? null,
      created: before?.created ?? t.created,
      ended: t.ended ?? before?.ended ?? null,
    });
  }
  return [...byId.values()];
}

export function TaskStates({ agentId, messages, children }: { agentId: string; messages: ChatMessage[]; children: React.ReactNode }) {
  const seen = useMemo(() => tasksOf(messages), [messages]);
  const [board, setBoard] = useState<Map<string, Board>>(new Map());
  const open = seen.filter((t) => t.assignee && !FINAL.includes(board.get(t.taskId)?.state ?? t.state));
  const key = open.map((t) => `${t.assignee}:${t.taskId}`).sort().join(",");

  const read = useCallback(async () => {
    if (!key) return;
    const groups = new Map<string, string[]>();
    for (const k of key.split(",")) {
      const [assignee, id] = k.split(":");
      groups.set(assignee, [...(groups.get(assignee) ?? []), id]);
    }
    const found = await Promise.all(
      [...groups].map(([profile, ids]) =>
        apiFetch<{ taches: { id: string; statut: string; resume: string | null; blocage: string | null; creee: number | null; debut: number | null; fin: number | null }[] | null }>(
          `/api/agents/${agentId}/taches?profile=${encodeURIComponent(profile)}&ids=${ids.join(",")}`
        ).then((r) => r.taches ?? [], () => [])
      )
    );
    setBoard((prev) => {
      const next = new Map(prev);
      for (const t of found.flat()) {
        const state = taskStateOf(t.statut);
        if (state) {
          next.set(t.id, {
            state,
            detail: state === "blocked" ? blockReason(t.blocage) : state === "done" || state === "review" ? line(t.resume) : null,
            created: ms(t.creee),
            started: ms(t.debut),
            ended: state === "done" || state === "review" ? ms(t.fin) : null,
          });
        }
      }
      return next;
    });
  }, [agentId, key]);

  // A new task in the conversation reads at once (`round` changes with the set of open tasks).
  const round = useMemo(() => [...key].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 0), [key]);
  usePoll(read, { enabled: Boolean(key), everyMs: POLL_MS, immediate: true, runOnShow: true, live: true, minMs: POLL_MS, liveMs: POLL_MS, agentId, round });

  const value = useMemo(() => {
    const map = new Map<string, LiveTask>();
    for (const t of seen) {
      const b = board.get(t.taskId);
      map.set(t.taskId, {
        state: b?.state ?? t.state,
        detail: b?.detail ?? t.detail,
        assignee: t.assignee,
        created: b?.created ?? t.created,
        started: b?.started ?? null,
        ended: b?.ended ?? t.ended,
      });
    }
    return map;
  }, [seen, board]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
