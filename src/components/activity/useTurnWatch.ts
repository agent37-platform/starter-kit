"use client";

import { useEffect, useRef } from "react";
import { apiFetch } from "@/lib/api";
import { parseApproval } from "@/lib/approval";
import { splitSSE, WATCH_TTL_MS, type Outcome, type Turn } from "@/lib/activity";
import { instanceEvents, nextEvent } from "@/lib/instance-events";
import { profileQuery } from "@/lib/profile-id";
import type { SessionDetail } from "@/lib/types";
import type { ActivityActions } from "./ActivityProvider";

// Without the stream, the session is asked again after 15 s, then less and less often, up to every 30 s;
// with it, the turn's end says when, and a look every minute is the net.
const POLL_MS = 15_000;
const POLL_MAX_MS = 30_000;
const LIVE_NET_MS = 60_000;

// Each wait takes its listeners back whichever way it ends: a turn followed for two hours adds none.
const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const done = () => (clearTimeout(t), signal.removeEventListener("abort", done), resolve());
    const t = setTimeout(done, ms);
    signal.addEventListener("abort", done, { once: true });
  });

// Nothing is asked while the tab is hidden.
const visible = (signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (document.visibilityState !== "hidden" || signal.aborted) return resolve();
    const done = () => (document.removeEventListener("visibilitychange", on), signal.removeEventListener("abort", done), resolve());
    const on = () => document.visibilityState !== "hidden" && done();
    document.addEventListener("visibilitychange", on);
    signal.addEventListener("abort", done, { once: true });
  });

// The terminal event of a reattached stream, or null when it ends without one.
// What the follower hears besides the end: an agreement asked or settled, for the bell (Leslie, 26/11).
type Heard = (event: string, data: Record<string, unknown>) => void;

async function readTerminal(body: ReadableStream<Uint8Array>, signal: AbortSignal, heard: Heard): Promise<{ outcome: Outcome; text: string } | null> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let text = "";
  try {
    while (!signal.aborted) {
      const { done, value } = await reader.read();
      if (done) return null;
      const { events, rest } = splitSSE(buffer + decoder.decode(value, { stream: true }));
      buffer = rest;
      for (const { event, data } of events) {
        if (event === "response.approval_requested" || event === "response.approval_resolved") heard(event, data);
        if (event === "response.output_text.delta" && typeof data.text === "string") text += data.text;
        if (event === "response.completed") return { outcome: "completed", text: typeof data.output_text === "string" ? data.output_text : text };
        if (event === "response.failed") return { outcome: "failed", text: "" };
      }
    }
    return null;
  } finally {
    reader.cancel().catch(() => {});
  }
}

// Follow a turn no chat streams any more: its stream first, then the session until it names no
// running response (a stream cut by the host's time limit, or a response the gateway forgot).
async function follow(t: Turn, signal: AbortSignal, heard: Heard): Promise<{ outcome: Outcome; text: string } | null> {
  try {
    const res = await fetch(`/api/agents/${t.agentId}/chat/responses/${encodeURIComponent(t.responseId!)}/stream`, { signal });
    if (res.ok && res.body) {
      const end = await readTerminal(res.body, signal, heard);
      if (end) return end;
    } else {
      await res.body?.cancel().catch(() => {});
    }
  } catch {
    if (signal.aborted) return null;
  }
  const url = `/api/agents/${t.agentId}/chat/sessions/${encodeURIComponent(t.sessionId!)}${profileQuery(t.profile)}`;
  let delay = POLL_MS;
  while (!signal.aborted && Date.now() - t.startedAt < WATCH_TTL_MS) {
    await visible(signal);
    if (signal.aborted) break;
    try {
      const s = await apiFetch<SessionDetail>(url);
      if (s.active_response_id !== t.responseId) {
        const last = [...(s.history ?? [])].reverse().find((h) => h.role === "assistant");
        return { outcome: "completed", text: last?.content ?? "" };
      }
    } catch {
      // Try again on the next round.
    }
    // The instance's stream is up: the end of this session's turn wakes the watch; the poll is the net.
    if (instanceEvents.connected(t.agentId)) {
      const wake = new AbortController();
      const stop = () => wake.abort();
      signal.addEventListener("abort", stop, { once: true });
      await Promise.race([sleep(LIVE_NET_MS, wake.signal), nextEvent(instanceEvents, t.agentId, { types: ["turn.ended", "instance.changed"], profile: t.profile }, wake.signal)]);
      wake.abort();
      signal.removeEventListener("abort", stop);
      continue;
    }
    await sleep(delay, signal);
    delay = Math.min(Math.round(delay * 1.5), POLL_MAX_MS);
  }
  return null;
}

// One follower per watched turn, stopped when the turn leaves the watch (reattached, deleted).
export function useTurnWatch(turns: Record<string, Turn>, actions: ActivityActions) {
  const running = useRef(new Map<string, AbortController>());

  useEffect(() => {
    for (const [id, ctrl] of running.current) {
      if (turns[id]?.mode !== "watch") {
        ctrl.abort();
        running.current.delete(id);
      }
    }
    for (const t of Object.values(turns)) {
      if (t.mode !== "watch" || running.current.has(t.id)) continue;
      const ctrl = new AbortController();
      running.current.set(t.id, ctrl);
      const heard: Heard = (event, data) => {
        const id = typeof data.request_id === "string" ? data.request_id.trim() : "";
        if (!id || !t.responseId) return;
        if (event === "response.approval_resolved") return actions.settled(id);
        const expires = typeof data.expires_at === "string" ? Date.parse(data.expires_at) : NaN;
        const message = typeof data.message === "string" ? data.message.trim().slice(0, 8000) : "";
        actions.asked(
          { requestId: id, agentId: t.agentId, profile: t.profile, sessionId: t.sessionId, responseId: t.responseId, message, choices: parseApproval(data)?.choices, expiresAt: Number.isFinite(expires) ? expires : Date.now() + 300_000, askedAt: Date.now() },
          false
        );
      };
      void follow(t, ctrl.signal, heard).then((end) => {
        if (ctrl.signal.aborted) return;
        running.current.delete(t.id);
        if (end) actions.finish(t.id, end.outcome, end.text, "watch");
        else actions.drop(t.id);
      });
    }
  }, [turns, actions]);

  useEffect(() => {
    const map = running.current;
    return () => {
      for (const c of map.values()) c.abort();
      map.clear();
    };
  }, []);
}
