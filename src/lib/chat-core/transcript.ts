// A thread on screen = the transcript read from the instance + the live turn laid over it.
// Pure, for `node --test` and for the mobile app's copy (docs: yelema-platform docs/plans/mobile-noyau-chat.md).

import { toMs } from "../activity.ts";
import { attachedFiles, cleanUserMessage } from "../chat-errors.ts";
import { isSteer, steerText } from "../chat-queue.ts";
import { visibleHistory } from "../compaction.ts";
import { withoutRunningTurn } from "../turn-idempotency.ts";
import { FILES_ONLY_PROMPT, type SessionDetail } from "../types.ts";
import { uid, type ChatMessage } from "../../components/chat/types.ts";

/** What a live turn shows: the member's bubbles, the reply in progress, the messages waiting after it. */
export interface RunBubbles {
  done: boolean;
  users: ChatMessage[];
  earlier: ChatMessage[];
  assistant: ChatMessage;
  queue: { user: ChatMessage }[];
  /** What was sent, as the engine stores it (absent for a reattached run). */
  sent?: { role: "user"; content: string; at: number };
  responseId: string | null;
}

export function mapHistory(history: SessionDetail["history"]): ChatMessage[] {
  // A message the runtime sent again with its continuation order is the member's once: the copy goes.
  const rows = visibleHistory(history ?? []).filter((h, i, all) => {
    if (h.role !== "user" || i === 0) return true;
    const own = cleanUserMessage(steerText(h.content ?? ""));
    const prev = all[i - 1];
    return !(own !== steerText(h.content ?? "").trim() && prev.role === "user" && cleanUserMessage(steerText(prev.content ?? "")) === own);
  });
  return rows.map((h) => {
    // The files of a member's turn come back inside its text: shown as chips, as when it was sent.
    const sent = h.role === "user" ? attachedFiles(cleanUserMessage(steerText(h.content ?? ""))) : null;
    return {
      id: h.id || uid("h"),
      role: h.role,
      content: sent ? (sent.files.length && sent.text === FILES_ONLY_PROMPT ? "" : sent.text) : (h.content ?? ""),
      ...(sent?.files.length ? { attachments: sent.files } : {}),
      thinking: h.thinking,
      ...(h.files?.length ? { files: h.files } : {}),
      ...(h.created_at ? { at: toMs(h.created_at) } : {}),
      ...(h.role === "user" && isSteer(h.content ?? "") ? { steered: true } : {}),
    };
  });
}

// Hermes writes a turn as it goes: a transcript read mid-turn already holds what the live bubbles show.
// Once the run is done, the transcript holds the whole turn and wins.
export function mergeLiveRun(history: ChatMessage[], run: RunBubbles): ChatMessage[] {
  if (run.done) return history;
  return [...withoutRunningTurn(history, run.sent), ...run.users, ...run.earlier, run.assistant, ...run.queue.map((q) => q.user)];
}

export interface ThreadView {
  messages: ChatMessage[];
  streaming: boolean;
  /** The run is over: drop it from the registry. */
  forget: boolean;
  /** The transcript lacks the turn (a reattached run has no user bubble): read it again. */
  refetch: boolean;
}

/** What to show once a thread's read answers, given the run known for it (if any). */
export function threadOnRead(history: ChatMessage[], run: RunBubbles | null, activeResponseId: string | null): ThreadView {
  if (!run) return { messages: history, streaming: false, forget: false, refetch: false };
  // The turn ended while the read was out: a snapshot still naming it predates its persist.
  if (run.done && activeResponseId === run.responseId) {
    return run.users.length
      ? { messages: [...history, ...run.users, ...run.earlier, run.assistant], streaming: false, forget: true, refetch: false }
      : { messages: history, streaming: false, forget: true, refetch: true };
  }
  return { messages: mergeLiveRun(history, run), streaming: !run.done, forget: run.done, refetch: false };
}
