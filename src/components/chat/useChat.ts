"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch, readApiError } from "@/lib/api";
import { addApproval, answerOutcome, autoApproves, expireOpen, hasOpenApproval, isApprovalChoice, parseApproval, replaceOpen, settleApproval, type ApprovalChoice, type ApprovalState } from "@/lib/approval";
import { cached, cachedFetch, forget, remember, whenKept } from "@/lib/client-cache";
import { finishTiming, keepLast, mark, startTiming, type TurnTiming } from "@/lib/chat-timing";
import { chatFailureMessage, OFFLINE, restartingOr, TURN_FAILED } from "@/lib/chat-errors";
import { failureFallback, parseTurnStatus, type TurnStatus } from "@/lib/turn-status";
import { batchQueued, hasWritten, insertBefore, isSteer, placeSplit, splitReply, steerText, takeWaiting, unreadSteerCount } from "@/lib/chat-queue";
import { profileQuery } from "@/lib/profile-id";
import { keepAccord } from "@/components/approvals/useAccords";
import { toolPhrase } from "@/lib/tool-steps";
import { isNetworkError, newMessageKey, withoutRunningTurn } from "@/lib/turn-idempotency";
import { forgetRunningTurn, keepRunningTurn, runningTurn } from "@/lib/running-turns";
import { maskLive, finalReply } from "@/lib/turn-reply";
import { visibleHistory } from "@/lib/compaction";
import { attachedFiles, cleanUserMessage } from "@/lib/chat-errors";
import { useTurnReporter } from "@/components/activity/hooks";
import { systemNotify } from "@/components/activity/system-notify";
import { alertInTab } from "@/components/activity/DeliverableWatcher";
import { isDialogSend } from "@/lib/send-accounts";
import { FILES_ONLY_PROMPT, type SessionDetail } from "@/lib/types";
import { uid, type ChatMessage, type ChatSettings, type MessageAttachment, type ToolEvent, type ToolStatus } from "./types";
import { toMs } from "@/lib/activity";
import { frameBatch } from "@/lib/frame-batch";
import { responsePath, sessionPath } from "@/lib/api-paths";
import { directStream } from "@/lib/direct-stream";
import { busyResponseId, joinMode } from "@/lib/turn-busy";
import { CONVERSATION_CLOSED, EXPERT_STARTING, isConversationClosed, isExpertStarting, retryAfterSeconds } from "@/lib/coffret";
import { refreshCoffretCards } from "@/components/noel/useCoffret";
import { turnModelFields } from "./rememberedSettings";

export interface SendSettings extends Partial<ChatSettings> {
  files?: string[];
  // Display metadata for the same files (name/path/isImage) — rendered as chips in the user bubble.
  attachments?: MessageAttachment[];
  /** Model picked in the menu for this turn (`turnModelFields`). */
  modelExplicit?: boolean;
  /** L'issue du tour (l'ouverture d'un coffret la suit pour réessayer) ; `retryAfterS` : l'attente demandée. */
  onOutcome?: (o: TurnOutcome) => void;
}
export type TurnOutcome = { ok: true } | { ok: false; retryAfterS: number | null; stopped: boolean };

interface UseChatArgs {
  agentId: string;
  // The expert's Hermes profile, or null for the instance's default home. Sent on every turn and
  // on every session read: the instance does not remember it per session.
  profile: string | null;
  sessionId: string | null;
  // Bumped by the provider when the instance reports new activity on this thread: re-read it.
  refreshToken?: number;
  // Called once when a brand-new conversation mints its session id mid-stream. The provider
  // records the rail row; `promote` says whether to also make it the open thread (false when the
  // user has already moved on and the run is finishing in the background).
  onSessionCreated: (sessionId: string, title: string, opts?: { promote?: boolean }) => void;
  // Called when an existing thread gets a new turn, so the rail can bubble it to the top.
  onActivity?: (sessionId: string) => void;
}

// Parse a fetch SSE stream into (event, data) pairs. Handles CRLF, multi-line data, and
// `:keepalive` comment lines. There is no [DONE] sentinel — the stream just ends.
async function readSSE(
  body: ReadableStream<Uint8Array>,
  onEvent: (event: string, data: Record<string, unknown>) => void,
  signal: AbortSignal
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      if (signal.aborted) break;
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      buffer = buffer.replace(/\r\n/g, "\n");

      let idx: number;
      while ((idx = buffer.indexOf("\n\n")) !== -1) {
        const block = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);

        let event = "message";
        const dataLines: string[] = [];
        for (const line of block.split("\n")) {
          if (!line || line.startsWith(":")) continue; // blank or keepalive comment
          if (line.startsWith("event:")) event = line.slice(6).trim();
          else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
        }
        if (!dataLines.length) continue;

        let data: Record<string, unknown> = {};
        try {
          data = JSON.parse(dataLines.join("\n")) as Record<string, unknown>;
        } catch {
          data = {};
        }
        onEvent(event, data);
      }
    }
  } finally {
    reader.cancel().catch(() => {});
  }
}

// The browser's word on the network, read when a request fails (true where it cannot tell).
const isOnline = () => typeof navigator === "undefined" || navigator.onLine !== false;

function str(v: unknown): string | undefined {
  return typeof v === "string" ? v : undefined;
}

// A call the model is still writing is replaced by its start, which carries the arguments.
function openTool(tools: ToolEvent[] | undefined, call: ToolEvent): ToolEvent[] {
  const list = tools ?? [];
  const last = list[list.length - 1];
  if (last?.generating && last.tool === call.tool) return [...list.slice(0, -1), call];
  return [...list, call];
}

// Mark the most recent running tool of a given name as completed/failed.
function closeTool(tools: ToolEvent[] | undefined, name: string | undefined, status: ToolStatus, durationMs?: number): ToolEvent[] {
  const next = [...(tools ?? [])];
  for (let i = next.length - 1; i >= 0; i--) {
    if (next[i].tool === name && next[i].status === "running") {
      next[i] = { ...next[i], status, durationMs };
      return next;
    }
  }
  return next;
}

// A turn in flight (or just finished). Runs live in a session-keyed registry rather than in the
// React tree, so switching threads never cancels them: the stream keeps consuming in the
// background, and the run's bubbles are re-merged into view when the user returns to the thread.
interface LiveRun {
  /** null until response.created mints a session id (brand-new chat). */
  sessionId: string | null;
  responseId: string | null;
  abort: AbortController;
  /** The user bubbles of this turn (several when queued messages went out together); empty for a
   *  reattached run, whose transcript supplies them once the turn ends. */
  users: ChatMessage[];
  /** Latest immutable snapshot of the assistant bubble — updated via patchRun. */
  assistant: ChatMessage;
  done: boolean;
  /** Messages steered into this turn (in flight or accepted), shown before the reply they join. */
  steered: Queued[];
  /** Steers written before the engine named the turn: they leave at response.created. */
  waiting?: Queued[];
  /** What the member sees between their first bubbles and the reply in progress: the parts of the reply
   *  written before a message was added, and the messages added (Leslie B, 08/12). */
  earlier: ChatMessage[];
  /** Steer requests still in flight: the turn's end waits for them before dispatching the queue. */
  steers: Set<Promise<void>>;
  /** Messages the turn could not take, sent together as the next turn on the same session. */
  queue: Queued[];
  /** What was sent, as the engine stores it (absent for a reattached run). */
  sent?: { role: "user"; content: string; at: number };
  /** The text written before each tool: a step, taken out of the reply. */
  narration: string[];
  /** Where this turn's wait went (absent for a reattached run): see lib/chat-timing. */
  timing?: TurnTiming;
  model?: string | null;
  /** The reply as written since the last tool, unmasked: what is shown is always maskLive of all of it. */
  live?: string;
  /** Reattaches in a row after a stream cut without its end: bounded, so a stream that keeps dropping stops. */
  resumes?: number;
}

interface Queued {
  user: ChatMessage;
  settings: SendSettings;
}

// A 409 that names no running turn (an older gateway): waited out, as a fallback only.
const BUSY_RETRIES = 20;
const BUSY_WAIT_MS = 3000;
// A stream cut without its end (a proxy's limit, a network drop): reattached after this, this many times in a row.
const RESUME_WAIT_MS = 1_000;
const MAX_RESUMES = 10;

// --- Transcript merging ------------------------------------------------------------------------

function mapHistory(history: SessionDetail["history"]): ChatMessage[] {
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

// Overlay a live run's bubbles onto the fetched transcript, minus what Hermes already saved of the
// running turn (it writes as it goes); once the run is done, the transcript holds the whole turn and wins.
function mergeLiveRun(history: ChatMessage[], run: LiveRun): ChatMessage[] {
  if (run.done) return history;
  return [...withoutRunningTurn(history, run.sent), ...run.users, ...run.earlier, run.assistant, ...run.queue.map((q) => q.user)];
}

// A request cut before any answer is sent again with the same key: the gateway joins the turn it started.
const RESEND_WAITS_MS = [1_500, 4_000];

// The steers Hermes left unread: their own bubbles when they match, else one bubble with its text.
function takeUnread(run: LiveRun, pending: string): Queued[] {
  const n = unreadSteerCount(run.steered.map((q) => q.user.content), pending);
  if (n) return run.steered.splice(-n);
  const settings = run.steered[run.steered.length - 1]?.settings ?? {};
  return [{ user: { id: uid("u"), role: "user", content: pending.trim() }, settings }];
}

// The member's bubbles of a running turn, kept on the device for a reopening mid-turn (see running-turns).
function keepTurn(run: LiveRun): void {
  if (!run.responseId || !run.sessionId) return;
  const users = [...run.users, ...run.steered.map((q) => q.user)].map((u) => ({ id: u.id, content: u.content, at: u.at, files: u.files }));
  keepRunningTurn(run.responseId, { sessionId: run.sessionId, sent: run.sent, users });
}

// One thread's history as last read in this tab. The instance belongs to one member, so its id
// carries the user.
const historyKey = (agentId: string, q: string, sessionId: string) => `chat:${agentId}${q}:${sessionId}`;
// A thread read ahead (a row hovered or shown) serves its opening once, if this recent: one read, not two.
// A send in the thread since makes that read stale: the key counts the thread's sends.
const AHEAD_MS = 8_000;
const REFRESH_HINT_MS = 300;
const sends = new Map<string, number>();
const aheadKey = (key: string) => `ahead:${key}:${sends.get(key) ?? 0}`;
// When each thread's kept copy was read (the read's start): an older read landing late never replaces it.
const readAt = new Map<string, number>();
function keepThread(key: string, startedAt: number, history: ChatMessage[]): ChatMessage[] {
  const kept = cached<ChatMessage[]>(key);
  if (kept && (readAt.get(key) ?? 0) > startedAt) return kept;
  readAt.set(key, startedAt);
  return remember(key, history);
}
// Each thread's own model (`sessions.model`): a reopened conversation sends it back, never the menu's last choice.
const modelOf = new Map<string, string>();
const noteModel = (key: string, model: string | null | undefined): void => void (model && modelOf.set(key, model));
type Read = SessionDetail & { startedAt: number };
const fetchThread = (agentId: string, q: string, sessionId: string): Promise<Read> => {
  const startedAt = Date.now();
  return apiFetch<SessionDetail>(sessionPath(agentId, sessionId, q)).then((res) => ({ ...res, startedAt }));
};
function readThread(agentId: string, q: string, sessionId: string): Promise<Read> {
  const k = aheadKey(historyKey(agentId, q, sessionId));
  return cachedFetch(k, () => fetchThread(agentId, q, sessionId), AHEAD_MS).finally(() => forget(k));
}

/** The thread the page read on the server: the opening joins that reading instead of asking again (null = it asks).
 *  Promise.resolve: it reaches the browser as React's thenable, whose then() returns nothing (crashed every ?session= load). */
export function seedThread(agentId: string, profile: string | null, sessionId: string, reading: PromiseLike<SessionDetail | null>): void {
  const q = profileQuery(profile);
  const startedAt = Date.now();
  void cachedFetch(aheadKey(historyKey(agentId, q, sessionId)), () => Promise.resolve(reading).then((res) => (res ? { ...res, startedAt } : fetchThread(agentId, q, sessionId))), AHEAD_MS).catch(() => undefined);
}

/** Reads a thread ahead of its click: its messages then paint at once, and the opening asks nothing more. */
export function prefetchThread(agentId: string, profile: string | null, sessionId: string): void {
  const q = profileQuery(profile);
  const key = historyKey(agentId, q, sessionId);
  const k = aheadKey(key);
  cachedFetch(k, () => fetchThread(agentId, q, sessionId), AHEAD_MS).then((res) => {
    // A send in the thread since this read started: its copy predates the turn.
    if (aheadKey(key) === k) keepThread(key, res.startedAt, mapHistory(res.history));
    noteModel(key, res.model);
    // Past AHEAD_MS it serves nothing: the whole thread is not kept in the tab for it.
    setTimeout(() => cached(k) === res && forget(k), AHEAD_MS);
  }, () => undefined);
}

export function useChat({ agentId, profile, sessionId, refreshToken = 0, onSessionCreated, onActivity }: UseChatArgs) {
  const q = profileQuery(profile);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  // A thread opening is loading until a copy or its read is there (the server's HTML included).
  const [loadingHistory, setLoadingHistory] = useState(sessionId !== null);
  // A kept copy of the thread is on screen while its fresh read is out.
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sessionModel, setSessionModel] = useState<string | null>(null);
  // The connection back: the « no Internet » line goes, the member writes again.
  useEffect(() => {
    const back = () => setError((e) => (e === OFFLINE ? null : e));
    window.addEventListener("online", back);
    return () => window.removeEventListener("online", back);
  }, []);
  // Tells the app-wide tracker when a turn starts and ends, for the notifications.
  const turns = useTurnReporter(agentId, profile);

  // Turns in flight (or recently finished), keyed by session id. The registry outlives thread
  // switches, so a started response always runs to completion and is re-merged on return.
  const runsRef = useRef<Map<string, LiveRun>>(new Map());
  // The run started from the New Chat view, until response.created mints its session id (or the
  // user leaves the view, which unbinds it — the run itself keeps going).
  const newChatRunRef = useRef<LiveRun | null>(null);
  const activeSessionRef = useRef<string | null>(sessionId);
  // Set just before we promote a freshly-created session, so the load effect doesn't clobber
  // the in-flight stream with a history fetch when `sessionId` flips to the new id.
  const skipLoadRef = useRef<string | null>(null);
  // Starts a turn; behind a ref because consume() (defined first) dispatches the queue with it.
  const startTurnRef = useRef<(sessionId: string | null, batch: Queued[]) => void>(() => {});
  // Follows a turn whose stream was cut; behind a ref because consume() is defined before startReattach.
  const resumeRef = useRef<(cut: LiveRun, waiting: Queued[]) => void>(() => {});
  const steerRef = useRef<(run: LiveRun, item: Queued) => void>(() => {});

  // Latest provider callbacks behind stable refs, so the long-lived stream consumers and the
  // load effect don't churn identity when the provider re-renders (e.g. on tab flips).
  const onSessionCreatedRef = useRef(onSessionCreated);
  onSessionCreatedRef.current = onSessionCreated;
  const onActivityRef = useRef(onActivity);
  onActivityRef.current = onActivity;

  // Whether this run's thread is the one on screen — only then do its patches hit React state.
  const isViewed = useCallback((run: LiveRun) => {
    return run.sessionId ? activeSessionRef.current === run.sessionId : newChatRunRef.current === run;
  }, []);

  // The on-screen snapshots of the live runs, one state update per frame however many deltas arrive.
  const [frames] = useState(() =>
    frameBatch<LiveRun, ChatMessage>((pending) => {
      const shown = [...pending].filter(([run]) => isViewed(run)).map(([, snapshot]) => snapshot);
      if (!shown.length) return;
      setMessages((prev) => {
        let next = prev;
        for (const snapshot of shown) {
          const i = prev.findLastIndex((m) => m.id === snapshot.id);
          if (i < 0) continue;
          if (next === prev) next = [...prev];
          next[i] = snapshot;
        }
        return next;
      });
    })
  );
  useEffect(() => () => frames.cancel(), [frames]);

  // Update a run's assistant snapshot, and mirror it into the visible messages when its thread
  // is on screen. Backgrounded runs just accumulate — re-merged when the user returns.
  const patchRun = useCallback(
    (run: LiveRun, fn: (m: ChatMessage) => ChatMessage) => {
      run.assistant = fn(run.assistant);
      if (isViewed(run)) frames.push(run, run.assistant);
    },
    [isViewed, frames]
  );

  // Drop a run everywhere: registry and new-chat binding.
  const forgetRun = useCallback((run: LiveRun) => {
    if (run.sessionId && runsRef.current.get(run.sessionId) === run) {
      runsRef.current.delete(run.sessionId);
    }
    if (newChatRunRef.current === run) newChatRunRef.current = null;
  }, []);

  // Cancel a turn upstream so the agent actually stops working — dropping the local SSE alone
  // does NOT stop server-side generation (only the cancel endpoint does).
  const cancelUpstream = useCallback(
    (rid: string | null) => {
      if (rid) apiFetch(responsePath(agentId, rid, "cancel"), { method: "POST" }).catch(() => {});
    },
    [agentId]
  );

  // Re-pull the transcript for the on-screen thread (used when a reattached turn ends — the
  // persisted transcript supplies the full pair, including the user row the reattach lacked).
  const refreshHistory = useCallback(
    async (sid: string) => {
      try {
        const res = await fetchThread(agentId, q, sid);
        noteModel(historyKey(agentId, q, sid), res.model);
        const history = keepThread(historyKey(agentId, q, sid), res.startedAt, mapHistory(res.history));
        if (activeSessionRef.current !== sid || runsRef.current.get(sid)) return;
        setMessages(history);
        setIsStreaming(false);
      } catch {
        // Leave whatever's on screen.
      }
    },
    [agentId, q]
  );

  // Activity from another channel (Telegram, a routine…) on the open thread; skipped mid-turn.
  useEffect(() => {
    if (refreshToken && sessionId) void refreshHistory(sessionId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshToken]);

  // Drain a turn's SSE stream into its run. Shared by send() and reattach; runs to completion
  // even when the thread is backgrounded — only the on-screen mirroring is gated.
  const consume = useCallback(
    async (run: LiveRun, body: ReadableStream<Uint8Array>) => {
      let streamError: string | null = null;
      let sawTerminal = false;
      let pendingSteer = "";
      // The state standing when the turn fails: a spent quota says why, rather than the generic sentence.
      let lastStatus: TurnStatus | null = null;
      // A read that broke mid-turn (a proxy killed the connection): followed again below when it can be.
      let cut: unknown = null;
      let resumed = false;
      try {
        await readSSE(
          body,
          (event, data) => {
            switch (event) {
              case "response.created": {
                if (run.timing) mark(run.timing, "created", performance.now());
                run.responseId = str(data.id) ?? run.responseId;
                const sid = str(data.session_id);
                if (!run.sessionId && sid) {
                  // Brand-new chat: file the run under its minted session. Only promote it to
                  // the open thread if the user is still on the New Chat view it started from.
                  run.sessionId = sid;
                  runsRef.current.set(sid, run);
                  noteModel(historyKey(agentId, q, sid), run.model);
                  const promote = newChatRunRef.current === run;
                  if (promote) {
                    newChatRunRef.current = null;
                    activeSessionRef.current = sid;
                    skipLoadRef.current = sid;
                  }
                  onSessionCreatedRef.current(sid, run.users[0]?.content.slice(0, 80) ?? "New chat", { promote });
                }
                turns.bind(run);
                keepTurn(run);
                // Messages added while the turn was not yet named go into it now.
                for (const item of run.waiting?.splice(0) ?? []) {
                  run.steered = run.steered.filter((q) => q !== item);
                  steerRef.current(run, item);
                }
                break;
              }
              case "response.reasoning.delta": {
                if (run.timing) mark(run.timing, "first", performance.now());
                const t = str(data.text);
                if (t) patchRun(run, (m) => ({ ...m, thinking: (m.thinking ?? "") + t }));
                break;
              }
              case "response.output_text.delta": {
                if (run.timing) mark(run.timing, "first", performance.now());
                const t = str(data.text);
                if (t) {
                  lastStatus = null;
                  run.live = (run.live ?? "") + t;
                  const shown = maskLive(run.live);
                  patchRun(run, (m) => ({ ...m, compacting: false, status: undefined, content: shown }));
                }
                break;
              }
              case "response.tool_call.generating":
              case "response.tool_call.started": {
                const tool = str(data.tool) ?? "tool";
                const args = data.arguments && typeof data.arguments === "object" ? (data.arguments as Record<string, unknown>) : undefined;
                const generating = event === "response.tool_call.generating";
                if (run.timing) {
                  mark(run.timing, "first", performance.now());
                  if (!generating) run.timing.tools += 1;
                }
                const said = run.assistant.content.trim();
                if (said) run.narration.push(said);
                run.live = "";
                lastStatus = null;
                patchRun(run, (m) => ({ ...m, compacting: false, status: undefined, content: "", said: said ? [...(m.said ?? []), said] : m.said, tools: openTool(m.tools, { tool, status: "running", phrase: toolPhrase(tool, args), generating }) }));
                break;
              }
              case "response.tool_call.completed":
                patchRun(run, (m) => ({
                  ...m,
                  tools: closeTool(m.tools, str(data.tool) ?? "tool", "completed", typeof data.duration_ms === "number" ? data.duration_ms : undefined),
                }));
                break;
              case "response.tool_call.failed":
                patchRun(run, (m) => ({ ...m, tools: closeTool(m.tools, str(data.tool) ?? "tool", "error") }));
                break;
              // The conversation grew too long: the runtime summarises its start before answering, which can take a
              // minute or two. Said while it happens (Leslie, 09/11: « on aurait pu être prévenu »), not afterwards.
              case "response.compaction.started":
                patchRun(run, (m) => ({ ...m, compacting: true, status: undefined }));
                break;
              case "response.compaction.completed":
                patchRun(run, (m) => ({ ...m, compacting: false }));
                break;
              // The turn waits: quota spent, servers overloaded, or nothing for a minute. The runtime's sentence, as
              // is, under the bubble; the next state replaces it (contract of 09/11).
              case "response.status": {
                const status = parseTurnStatus(data);
                if (!status) break;
                lastStatus = status;
                patchRun(run, (m) => ({ ...m, status }));
                break;
              }
              case "response.approval_requested": {
                const a = parseApproval(data);
                if (!a) break;
                const texts = [run.sent?.content ?? "", ...run.users.map((u) => u.content)];
                if (run.responseId && autoApproves(texts, a.message, isDialogSend)) {
                  // Sent from « Envoyer »: that click was the member's yes (Leslie, 17/11). Given at once, said on the card.
                  patchRun(run, (m) => ({ ...m, approvals: addApproval(m.approvals, { ...a, auto: true, state: "sending", choice: "once" }) }));
                  const settle = (state: ApprovalState) => patchRun(run, (m) => ({ ...m, approvals: settleApproval(m.approvals, a.requestId, state, "once") }));
                  void fetch(responsePath(agentId, run.responseId, "approval"), {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ request_id: a.requestId, choice: "once" }),
                  }).then((res) => answerOutcome(res.status), () => "error" as const).then((o) => settle(o === "error" ? "pending" : o));
                  break;
                }
                patchRun(run, (m) => ({ ...m, approvals: addApproval(m.approvals, a) }));
                // In the bell too, and a pop-up when this thread is not the one on screen (Leslie, 26/11).
                turns.asked(run, a, isViewed(run));
                // The expert waits a few minutes only: said outside the page too (Leslie, 17/11: the e-mail never left).
                // Off screen, the activity provider says it.
                if (document.visibilityState === "hidden" && isViewed(run)) {
                  alertInTab(1);
                  systemNotify("Votre accord est attendu", a.message.slice(0, 180), `accord-${a.requestId}`, () => {});
                }
                break;
              }
              case "response.approval_resolved": {
                const rid = str(data.request_id);
                if (rid) patchRun(run, (m) => ({ ...m, approvals: settleApproval(m.approvals, rid, "answered", isApprovalChoice(data.choice) ? data.choice : undefined) }));
                if (rid) turns.settled(rid);
                break;
              }
              case "response.completed": {
                sawTerminal = true;
                const final = str(data.output_text);
                // After a split the final text may be the part already shown above the added message: not twice.
                const shownBefore = run.earlier.filter((e) => e.role === "assistant").map((e) => e.content.trim());
                const reply = final ? finalReply(final, run.narration) : null;
                const content = reply != null && shownBefore.includes(reply.trim()) ? "" : reply;
                patchRun(run, (m) => ({ ...m, compacting: false, status: undefined, said: undefined, ...(content != null ? { content } : {}) }));
                pendingSteer = str(data.pending_steer) ?? "";
                break;
              }
              case "response.failed": {
                sawTerminal = true;
                const err = data.error as { message?: string } | undefined;
                // The instance's own reason is technical and in English: it stays in the browser console.
                if (err?.message) console.error("[chat] response.failed:", err.message);
                patchRun(run, (m) => ({ ...m, compacting: false, status: undefined }));
                streamError = chatFailureMessage(err?.message, failureFallback(lastStatus, TURN_FAILED), isOnline());
                break;
              }
            }
          },
          run.abort.signal
        );
      } catch (e) {
        if (run.abort.signal.aborted) throw e;
        cut = e;
      } finally {
        // A steer answered "not accepted" joins the queue: wait for the answers before reading it.
        while (run.steers.size) await Promise.allSettled([...run.steers]);
        run.done = true;
        // No terminal event: the turn may still run upstream, the tracker follows it (no-op once stopped).
        if (sawTerminal) {
          turns.end(run, streamError ? "failed" : "completed", streamError ?? undefined);
          reportTiming(run, profile, streamError ? "failed" : "completed");
        }
        else turns.detach(run);
        // Sweep any still-running tool spinners, and put a failure into the bubble itself so it
        // shows wherever the thread is next viewed — covers terminal events and a bare stream-end.
        patchRun(run, (m) => ({
          ...m,
          content: m.content || (streamError ? `_${streamError}_` : ""),
          compacting: false,
          status: undefined,
          tools: (m.tools ?? []).map((t) => (t.status === "running" ? { ...t, status: "completed" as const } : t)),
          approvals: expireOpen(m.approvals),
        }));
        // The end shows at once, before the streaming flag drops.
        frames.flush();
        if (sawTerminal) forgetRunningTurn(run.responseId);
        // Not named before it ended: the waiting messages go out as the next turn.
        const unnamed = takeWaiting(run);
        // A part opened by an added message that stayed empty leaves no blank bubble.
        const emptyPart = run.earlier.some((e) => e.role === "assistant") && !hasWritten(run.assistant) && !run.assistant.approvals?.length;
        if (emptyPart && isViewed(run)) setMessages((prev) => prev.filter((m) => m.id !== run.assistant.id));
        // The queued messages go out together on the same session — unless the user stopped or
        // deleted the thread. A stream that died without a terminal event may leave the session
        // busy a while longer; startTurn waits out the 409.
        // Steers Hermes did not read (pending_steer) lead the next turn, ahead of the queue.
        const unread = pendingSteer ? takeUnread(run, pendingSteer) : [];
        const next = !run.abort.signal.aborted && run.sessionId ? [...unread, ...unnamed, ...run.queue.splice(0)] : [];
        if (!sawTerminal && !run.abort.signal.aborted) {
          // The stream died without a terminal event: the turn still runs upstream. Follow it again at once
          // (the gateway replays it from the start), its waiting messages with it; past the bound, the next
          // visit reads the session's active_response_id.
          forgetRun(run);
          if (run.sessionId && run.responseId && (run.resumes ?? 0) < MAX_RESUMES) {
            resumeRef.current(run, next.splice(0));
            resumed = true;
          }
        }
        if (isViewed(run) && !resumed) {
          if (!next.length) setIsStreaming(false);
          if (streamError) setError(streamError);
          if (sawTerminal && run.users.length === 0 && run.sessionId) {
            // A reattached run has no user bubble; the turn just persisted, so swap the live
            // bubbles for the transcript's full pair.
            forgetRun(run);
            void refreshHistory(run.sessionId);
          }
        }
        if (next.length) startTurnRef.current(run.sessionId, next);
      }
      if (cut && !resumed) throw cut;
      return !streamError;
    },
    [patchRun, isViewed, forgetRun, refreshHistory, turns, profile, frames, agentId]
  );

  // Reattach to a turn that outlived this component (page reload / workspace re-entry): register
  // a synthetic run and replay its stream — the gateway replays every event from response.created
  // onward, then stays live. Returns the run so the caller can merge it right away.
  const startReattach = useCallback(
    (sid: string, responseId: string): LiveRun => {
      const run: LiveRun = {
        sessionId: sid,
        responseId,
        abort: new AbortController(),
        users: [],
        assistant: { id: uid("a"), role: "assistant", content: "", tools: [] },
        done: false,
        steered: [],
        earlier: [],
        steers: new Set(),
        queue: [],
        narration: [],
      };
      // The stream carries only the answer: what the member wrote comes back from this device.
      const kept = runningTurn(responseId, sid);
      if (kept) {
        run.users = kept.users.map((u): ChatMessage => ({ id: u.id, role: "user", content: u.content, at: u.at, files: u.files }));
        run.sent = kept.sent;
      }
      turns.start(run);
      runsRef.current.set(sid, run);
      void (async () => {
        let attached = false;
        try {
          const res = await directStream.reattach(agentId, profile, sid, responseId, run.abort.signal);
          if (!res.ok || !res.body) {
            // Gone (expired or a gateway restart) or transient — either way the transcript is
            // the best available view; a turn that is still running is rediscovered from
            // active_response_id on the next visit.
            turns.detach(run);
            run.done = true;
            forgetRun(run);
            void refreshHistory(sid);
            return;
          }
          attached = true;
          await consume(run, res.body);
        } catch (e) {
          turns.detach(run);
          run.done = true;
          forgetRun(run);
          if ((e as Error).name === "AbortError") return;
          // If it broke before attaching, nothing streamed into the bubble yet: fall back to the
          // transcript; a mid-replay drop keeps the partial on screen (consume already settled it).
          if (!attached) void refreshHistory(sid);
        }
      })();
      return run;
    },
    [agentId, profile, consume, refreshHistory, forgetRun, turns]
  );

  // A cut stream's turn, followed again: a reattached run takes its bubble's place and its waiting messages.
  resumeRef.current = (cut, waiting) => {
    const sid = cut.sessionId as string;
    setTimeout(() => {
      const followed = runsRef.current.get(sid);
      // Already followed (a thread reload reattached it): the waiting messages go to that run.
      if (followed) return void followed.queue.push(...waiting);
      const next = startReattach(sid, cut.responseId as string);
      next.resumes = (cut.resumes ?? 0) + 1;
      next.queue.push(...waiting);
      if (isViewed(next)) setMessages((prev) => prev.map((m) => (m.id === cut.assistant.id ? next.assistant : m)));
    }, RESUME_WAIT_MS);
  };

  // Stop any turn on a thread, locally and upstream — used when the thread itself is deleted.
  // With no in-memory run (e.g. after a reload), the session's active_response_id names the
  // response to cancel; cancelling an already-finished response is a no-op 200 upstream.
  const killRun = useCallback(
    (sid: string) => {
      const run = runsRef.current.get(sid);
      if (run && !run.done) {
        run.done = true;
        run.abort.abort();
        cancelUpstream(run.responseId);
        runsRef.current.delete(sid);
        turns.cancel(run);
      } else if (!run) {
        apiFetch<SessionDetail>(sessionPath(agentId, sid, q))
          .then((res) => cancelUpstream(res.active_response_id ?? null))
          .catch(() => {});
      }
    },
    [agentId, q, cancelUpstream, turns]
  );

  // Load history when the selected thread changes; reset for a fresh chat. Switching threads no
  // longer cancels an in-flight turn — the run keeps streaming in the background and both answers
  // land; only the explicit Stop button (or deleting the thread) cancels upstream.
  useEffect(() => {
    activeSessionRef.current = sessionId;
    setSessionModel(sessionId ? (modelOf.get(historyKey(agentId, q, sessionId)) ?? null) : null);
    // Opening a conversation wakes its expert (cold after 2 h idle) and fetches the ticket of its first send.
    void directStream.ticket(agentId, profile, sessionId, true);

    // `null` is both skipLoadRef's "unset" sentinel AND the New Chat sessionId; guard against
    // null so the New Chat transition (sessionId -> null) is NOT swallowed here and falls
    // through to clear messages below.
    if (skipLoadRef.current !== null && skipLoadRef.current === sessionId) {
      skipLoadRef.current = null;
      return; // we just created this session mid-stream — keep the live messages
    }

    // Leaving the New Chat view unbinds any pre-creation run (it keeps going; response.created
    // will file it under its minted session without promoting it).
    newChatRunRef.current = null;
    setError(null);
    setRefreshing(false);

    if (!sessionId) {
      setMessages([]);
      setIsStreaming(false);
      return;
    }

    const liveNow = runsRef.current.get(sessionId);
    setIsStreaming(!!liveNow && !liveNow.done);

    let cancelled = false;
    // A thread read before shows at once, as it was; the fresh read replaces it behind.
    const kept = liveNow ? undefined : cached<ChatMessage[]>(historyKey(agentId, q, sessionId));
    if (kept) setMessages(kept);
    setLoadingHistory(!kept);
    // « Mise à jour… » only for a read that does not answer at once (one read ahead just now does).
    let answered = false;
    let over = false;
    let hint: ReturnType<typeof setTimeout> | undefined;
    const showRefresh = () => {
      if (!over) hint ??= setTimeout(() => !cancelled && !over && setRefreshing(true), REFRESH_HINT_MS);
    };
    if (kept) showRefresh();
    // The device's copy of the thread (a reload) may land a moment later: it paints until the read answers.
    const offKept = kept || liveNow ? () => undefined : whenKept<ChatMessage[]>(historyKey(agentId, q, sessionId), (h) => {
      if (cancelled || answered) return;
      setMessages(h);
      setLoadingHistory(false);
      showRefresh();
    });
    readThread(agentId, q, sessionId)
      .then((res) => {
        answered = true;
        noteModel(historyKey(agentId, q, sessionId), res.model);
        if (cancelled) return;
        if (res.model) setSessionModel(res.model);
        const history = keepThread(historyKey(agentId, q, sessionId), res.startedAt, mapHistory(res.history));

        let run = runsRef.current.get(sessionId) ?? null;
        if (!run && res.active_response_id) {
          // A turn outlived this component (reload / workspace re-entry, any device): the
          // session names its running response — reattach and stream the rest of it live.
          run = startReattach(sessionId, res.active_response_id);
        }

        if (run) {
          if (run.done) {
            forgetRun(run);
            // The turn finished while this fetch was in flight: a snapshot that still names
            // this run as active predates the turn's persist, so its history lacks the turn —
            // keep the run's bubbles (or refetch when a reattached run has no user bubble).
            if (res.active_response_id === run.responseId) {
              if (run.users.length) {
                setMessages([...history, ...run.users, ...run.earlier, run.assistant]);
              } else {
                setMessages(history);
                void refreshHistory(sessionId);
              }
              setIsStreaming(false);
              return;
            }
          }
          setMessages(mergeLiveRun(history, run));
          setIsStreaming(!run.done);
        } else {
          setMessages(history);
          setIsStreaming(false);
        }
      })
      .catch((e) => {
        if (!cancelled) setError(chatFailureMessage((e as Error).message, (e as Error).message, isOnline()));
      })
      .finally(() => {
        // After a failure the device's copy may still land and paint, without the hint.
        over = true;
        clearTimeout(hint);
        if (cancelled) return;
        setLoadingHistory(false);
        setRefreshing(false);
      });

    return () => {
      cancelled = true;
      clearTimeout(hint);
      offKept();
    };
  }, [agentId, profile, q, sessionId, startReattach, forgetRun, refreshHistory]);

  // Like Telegram: a message sent while the expert answers shows at once and joins its turn (steer).
  // Files, an older image or a turn that just ended: it waits and goes out as the next turn instead.
  const steer = useCallback(
    (run: LiveRun, item: Queued) => {
      run.steered.push(item);
      keepTurn(run);
      if (!run.responseId) {
        (run.waiting ??= []).push(item);
        return;
      }
      const toQueue = () => {
        run.steered = run.steered.filter((q) => q !== item);
        run.earlier = run.earlier.filter((m) => m.id !== item.user.id);
        keepTurn(run);
        const queued = { ...item.user, queued: true, steered: false };
        run.queue.push({ ...item, user: queued });
        // Not part of this reply after all: it waits after it, as the next turn.
        if (isViewed(run)) setMessages((prev) => [...prev.filter((m) => m.id !== queued.id), queued]);
      };
      const body = JSON.stringify({ text: item.user.content, client_message_id: newMessageKey() });
      const post = () => apiFetch<{ accepted?: boolean }>(responsePath(agentId, run.responseId ?? "", "steer"), { method: "POST", body });
      // Sent again once if the answer was lost: the gateway answers a resent steer without adding it twice.
      const p = post()
        .catch((e: unknown) => (isNetworkError(e) ? new Promise((r) => setTimeout(r, RESEND_WAITS_MS[0])).then(post) : Promise.reject(e)))
        .then((r) => r.accepted === true, () => false)
        .then((accepted) => {
          if (!accepted) return toQueue();
          // An approval still waiting is withdrawn by the image (yelema-hermes L14): its card says so, no button left.
          const withdraw = (m: ChatMessage): ChatMessage => (hasOpenApproval(m.approvals) ? { ...m, approvals: replaceOpen(m.approvals) } : m);
          const touched = new Set([run.assistant, ...run.earlier].filter((m) => hasOpenApproval(m.approvals)).map((m) => m.id));
          if (!touched.size) return;
          run.assistant = withdraw(run.assistant);
          run.earlier = run.earlier.map(withdraw);
          if (isViewed(run)) setMessages((prev) => prev.map((m) => (touched.has(m.id) ? withdraw(m) : m)));
        })
        .finally(() => run.steers.delete(p));
      run.steers.add(p);
    },
    [agentId, isViewed]
  );
  steerRef.current = steer;

  // A message for a turn already running: into it as text (steer), else waiting after it (queue).
  const handOff = useCallback(
    (live: LiveRun, user: ChatMessage, settings: SendSettings) => {
      const shown = isViewed(live);
      if (joinMode((settings.files ?? []).length, live.queue.length) === "steer") {
        if (hasWritten(live.assistant)) {
          // The reply already shows something: it stays, the message follows, the reply goes on below (Leslie B, 08/12).
          frames.flush();
          const { frozen, next, tail } = splitReply(live.assistant, uid("a"), live.live ?? live.assistant.content);
          if (frozen.content.trim()) live.narration.push(frozen.content.trim());
          live.live = tail;
          const added = { ...user, queued: undefined, steered: undefined };
          live.earlier.push(frozen, added);
          live.assistant = next;
          if (shown) setMessages((prev) => placeSplit(prev, frozen.id, frozen, added, next));
          steer(live, { user: added, settings });
          return;
        }
        const added = { ...user, queued: undefined, steered: true };
        live.earlier.push(added);
        if (shown) setMessages((prev) => insertBefore(prev, live.assistant.id, added));
        steer(live, { user: added, settings });
        return;
      }
      const queued = { ...user, queued: true, steered: undefined };
      live.queue.push({ user: queued, settings });
      if (shown) setMessages((prev) => [...prev, queued]);
    },
    [isViewed, steer, frames]
  );

  // A send refused because a turn still runs on the session (409 session_busy): that turn is followed, and the
  // messages join it as `send` would have, instead of waiting a minute and failing.
  const joinRunning = useCallback(
    (run: LiveRun, sid: string, responseId: string, batch: Queued[]) => {
      run.done = true;
      forgetRun(run);
      turns.cancel(run);
      const current = runsRef.current.get(sid);
      const live = current && !current.done ? current : startReattach(sid, responseId);
      // What the member added while this send waited for its answer follows the batch into the running turn.
      const all = [...batch, ...takeWaiting(run), ...run.queue.splice(0)];
      const ids = new Set(all.map((q) => q.user.id));
      if (isViewed(live)) setMessages((prev) => [...prev.filter((m) => !ids.has(m.id) && m.id !== run.assistant.id && m.id !== live.assistant.id), live.assistant]);
      for (const q of all) handOff(live, q.user, q.settings);
    },
    [forgetRun, turns, startReattach, isViewed, handOff]
  );

  // One turn on a session: its bubbles (queued ones lose their "en attente" mark), then the stream.
  // Several queued messages make one turn, their texts joined and their files merged.
  const startTurn = useCallback(
    async (sessionId: string | null, batch: Queued[]) => {
      const settings = batch[batch.length - 1].settings;
      const { text, files } = batchQueued(batch.map((q) => ({ text: q.user.content, files: q.settings.files ?? [] })));
      const startedAt = Date.now();
      const users = batch.map((q): ChatMessage => ({ ...q.user, at: startedAt, queued: undefined, steered: undefined }));
      const assistant: ChatMessage = { id: uid("a"), role: "assistant", content: "", tools: [] };
      const run: LiveRun = { sessionId, responseId: null, abort: new AbortController(), users, assistant, done: false, steered: [], earlier: [], steers: new Set(), queue: [], sent: { role: "user", content: text, at: startedAt }, narration: [], timing: startTiming(performance.now()), model: settings.model ?? null };
      turns.start(run);
      if (sessionId) {
        runsRef.current.set(sessionId, run);
        const key = historyKey(agentId, q, sessionId);
        sends.set(key, (sends.get(key) ?? 0) + 1);
        noteModel(key, run.model);
        if (run.model && activeSessionRef.current === sessionId) setSessionModel(run.model);
        // Bubble an existing thread to the top of the rail as soon as it gets a new turn.
        onActivityRef.current?.(sessionId);
      } else {
        newChatRunRef.current = run;
      }
      if (isViewed(run)) {
        const ids = new Set(users.map((m) => m.id));
        setMessages((prev) => [...prev.filter((m) => !ids.has(m.id)), ...users, assistant]);
        setIsStreaming(true);
      }

      try {
        const body = JSON.stringify({
          // The gateway takes no empty input: a files-only turn says so, as this app's route always did.
          input: text || FILES_ONLY_PROMPT,
          profile: profile ?? undefined,
          session_id: sessionId ?? undefined,
          ...turnModelFields(settings),
          files: files.length ? files : undefined,
          client_message_id: newMessageKey(),
          // `yelema_stream` (image I28): the text word by word, also when the browser talks to the gateway directly;
          // the instance's final answer (French, masked) replaces it on `response.completed`.
          metadata: { yelema_stream: true },
        });
        let res: Response;
        for (let attempt = 0, resend = 0; ; attempt++) {
          try {
            res = await directStream.turn(agentId, profile, sessionId, body, run.abort.signal);
          } catch (e) {
            if (!isNetworkError(e) || resend >= RESEND_WAITS_MS.length) throw e;
            await new Promise((r) => setTimeout(r, RESEND_WAITS_MS[resend++]));
            if (run.abort.signal.aborted) throw new DOMException("Arrêté", "AbortError");
            continue;
          }
          if (res.status !== 409 || attempt >= BUSY_RETRIES) break;
          // Another turn runs on the session (a cut stream's, another device's): join it, as `send` does for a live one.
          const running = sessionId ? busyResponseId(409, await res.clone().json().catch(() => null)) : null;
          if (running && sessionId) {
            void res.body?.cancel().catch(() => undefined);
            joinRunning(run, sessionId, running, batch);
            settings.onOutcome?.({ ok: true });
            return;
          }
          await new Promise((r) => setTimeout(r, BUSY_WAIT_MS));
          if (run.abort.signal.aborted) throw new DOMException("Arrêté", "AbortError");
        }

        if (run.timing) mark(run.timing, "accepted", performance.now());
        if (!res.ok || !res.body) {
          if (res.status === 409) {
            throw new Error("Votre expert termine sa réponse précédente. Patientez un instant, puis réessayez.");
          }
          const refusal = res.status === 403 || res.status === 503 ? await res.clone().json().catch(() => null) : null;
          if (isConversationClosed(res.status, refusal)) {
            refreshCoffretCards();
            throw new Error(CONVERSATION_CLOSED);
          }
          if (isExpertStarting(res.status, refusal)) throw Object.assign(new Error(EXPERT_STARTING), { retryAfterS: retryAfterSeconds(res.headers.get("Retry-After")) });
          // The space restarts or boots (the gateway or this app's route): said so, whoever answered,
          // unless our route named a precise cause (an outdated space answers 502 profile_unsupported).
          if ([502, 503, 504].includes(res.status)) throw new Error(await restartingOr(res));
          throw new Error(await readApiError(res, "Le message n’a pas pu être envoyé"));
        }

        const ok = await consume(run, res.body);
        settings.onOutcome?.(ok ? { ok: true } : { ok: false, retryAfterS: null, stopped: false });
      } catch (e) {
        run.done = true;
        const viewed = isViewed(run);
        // Drop the in-memory run: if only the local stream died (not the turn), revisiting the
        // thread rediscovers it from the session's active_response_id and reattaches.
        forgetRun(run);
        const aborted = (e as Error).name === "AbortError";
        settings.onOutcome?.({ ok: false, retryAfterS: (e as { retryAfterS?: number | null }).retryAfterS ?? null, stopped: aborted });
        if (!aborted) {
          turns.end(run, "failed", chatFailureMessage((e as Error).message, "", isOnline()));
          reportTiming(run, profile, "failed");
        }
        // Messages added before the turn was named never reached it: they lead the next turn, ahead of the queue.
        const next = !aborted && run.sessionId ? [...takeWaiting(run), ...run.queue.splice(0)] : [];
        // consume() may already have handed the queue to a newer turn: leave its state alone.
        const current = run.sessionId ? runsRef.current.get(run.sessionId) : newChatRunRef.current;
        if (viewed && !(current && current !== run && !current.done)) {
          if (!next.length) setIsStreaming(false);
          if (!aborted) setError(chatFailureMessage((e as Error).message, (e as Error).message || TURN_FAILED, isOnline()));
        }
        if (next.length) void startTurnRef.current(run.sessionId, next);
      }
    },
    [agentId, profile, consume, isViewed, forgetRun, turns, joinRunning]
  );
  startTurnRef.current = startTurn;

  const send = useCallback(
    (text: string, settings: SendSettings = {}) => {
      const trimmed = text.trim();
      if (!trimmed && !(settings.files ?? []).length) return;
      const user: ChatMessage = {
        id: uid("u"),
        role: "user",
        content: trimmed,
        attachments: settings.attachments?.length ? settings.attachments : undefined,
      };
      const live = activeSessionRef.current ? runsRef.current.get(activeSessionRef.current) : newChatRunRef.current;
      if (live && !live.done) return handOff(live, user, settings);
      setError(null);
      void startTurn(activeSessionRef.current, [{ user, settings }]);
    },
    [startTurn, handOff]
  );

  // The member's answer to an approval card. 409: it no longer waits (past its deadline, or answered elsewhere).
  const answerApproval = useCallback(
    async (messageId: string, requestId: string, choice: ApprovalChoice): Promise<void> => {
      const run = [newChatRunRef.current, ...runsRef.current.values()].find((r) => r && !r.done && r.assistant.id === messageId);
      const settle = (state: ApprovalState, c?: ApprovalChoice) => {
        if (run) return patchRun(run, (m) => ({ ...m, approvals: settleApproval(m.approvals, requestId, state, c) }));
        setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, approvals: settleApproval(m.approvals, requestId, state, c) } : m)));
      };
      if (!run?.responseId) return settle("expired");
      settle("sending", choice);
      const outcome = await fetch(responsePath(agentId, run.responseId, "approval"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ request_id: requestId, choice }),
      }).then((res) => answerOutcome(res.status), () => "error" as const);
      if (outcome !== "error") {
        turns.settled(requestId);
        // Kept in « Accords › Historique » (Leslie, 10/12): only what the instance took.
        const asked = run.assistant.approvals?.find((a) => a.requestId === requestId);
        if (outcome === "answered" && asked) void keepAccord(agentId, profile, asked.message, choice);
        return settle(outcome, choice);
      }
      settle("pending");
      setError("Votre réponse n’a pas pu être transmise. Réessayez.");
    },
    [agentId, profile, patchRun, turns]
  );

  // Reads the open thread again once something outside a turn wrote into it (a parked send's outcome).
  const reload = useCallback(() => {
    const sid = activeSessionRef.current;
    const run = sid ? runsRef.current.get(sid) : null;
    if (!sid || (run && !run.done)) return;
    if (run) forgetRun(run);
    void refreshHistory(sid);
  }, [forgetRun, refreshHistory]);

  // Stop the current turn: abort the local stream and cancel it upstream so the agent stops work.
  const stop = useCallback(() => {
    const run = activeSessionRef.current ? runsRef.current.get(activeSessionRef.current) : newChatRunRef.current;
    if (run && !run.done) {
      // Stop ends the whole burst: the messages still waiting are dropped with the turn.
      run.queue.length = 0;
      run.done = true;
      run.abort.abort();
      cancelUpstream(run.responseId);
      forgetRun(run);
      turns.cancel(run);
    }
    setMessages((prev) => (prev.some((m) => m.queued) ? prev.filter((m) => !m.queued) : prev));
    setIsStreaming(false);
  }, [cancelUpstream, forgetRun, turns]);

  // A message waiting for the reply in progress has not left yet: the member may take it back.
  const unqueue = useCallback((id: string) => {
    for (const run of [newChatRunRef.current, ...runsRef.current.values()]) {
      if (!run) continue;
      const i = run.queue.findIndex((q) => q.user.id === id);
      if (i >= 0) run.queue.splice(i, 1);
    }
    setMessages((prev) => prev.filter((m) => !(m.queued && m.id === id)));
  }, []);

  // On unmount, close the local streams only — the turns keep running server-side, and the next
  // mount (reload, workspace re-entry) reattaches via the session's active_response_id.
  useEffect(() => {
    const runs = runsRef.current;
    return () => {
      // The tracker keeps following the turns that are still running.
      for (const run of runs.values()) {
        if (!run.done) turns.detach(run);
        run.abort.abort();
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
      const fresh = newChatRunRef.current;
      if (fresh) turns.detach(fresh);
      fresh?.abort.abort();
    };
  }, []);

  return { messages, isStreaming, loadingHistory, refreshing, error, send, stop, killRun, unqueue, answerApproval, reload, sessionModel };
}

// The turn's times go to the host's logs (one line, see /api/metrics/chat) and stay in this
// browser, the last 50, under `yelema:latence`. Once per turn; never in the member's way.
const TIMING_STORE = "yelema:latence";
function reportTiming(run: LiveRun, profile: string | null, outcome: "completed" | "failed") {
  const t = run.timing;
  if (!t) return;
  run.timing = undefined;
  const record = finishTiming(t, performance.now(), { at: new Date(), profile, model: run.model ?? null, outcome });
  try {
    const kept = JSON.parse(localStorage.getItem(TIMING_STORE) ?? "[]");
    localStorage.setItem(TIMING_STORE, JSON.stringify(keepLast(Array.isArray(kept) ? kept : [], record)));
  } catch {
    // Private window or full storage: the server's line is enough.
  }
  try {
    const body = new Blob([JSON.stringify(record)], { type: "application/json" });
    if (!navigator.sendBeacon?.("/api/metrics/chat", body)) {
      void fetch("/api/metrics/chat", { method: "POST", body, keepalive: true }).catch(() => {});
    }
  } catch {
    // Measuring must never break a chat.
  }
}
