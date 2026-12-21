"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useActivityActions } from "@/components/activity/ActivityProvider";
import { apiFetch } from "@/lib/api";
import { pendingSendsPath } from "@/lib/api-paths";
import { answerOutcome, applyOutcome, heldApprovals, localAfter, localsAfterRead, threadSends, turnCardSignals, type PendingSend, type SendChoice, type SendLocal } from "@/lib/pending-sends";
import { profileQuery } from "@/lib/profile-id";
import type { ChatMessage } from "./types";

// An instance (or a gateway) without the routes is not asked again for a while: it answers 404 every time.
const UNSUPPORTED_MS = 10 * 60_000;
const unsupported = new Map<string, number>();
// Several reasons to read at the same instant (a turn's end expires its cards too) make one read.
const COALESCE_MS = 50;
// A card of the turn runs out a moment before the instance has parked its send.
const AFTER_DEADLINE_MS = 1_500;
const NONE: PendingSend[] = [];

interface Args {
  agentId: string;
  profile: string | null;
  sessionId: string | null;
  isStreaming: boolean;
  messages: ChatMessage[];
  /** The instance wrote the send's outcome into the conversation: read it again. */
  onThreadChanged: () => void;
}

export interface PendingSends {
  /** The cards of the open conversation, oldest first. */
  cards: { send: PendingSend; local?: SendLocal }[];
  /** Every send known for this conversation: an expired card of the turn it replaces is not shown. */
  known: readonly PendingSend[];
  answer: (send: PendingSend, choice: SendChoice) => void;
  recheck: () => void;
}

/**
 * The parked sends of one expert, read when a conversation opens, when a turn ends, when a card of the turn
 * runs out or is refused as no longer waiting — never on a timer of its own.
 */
export function usePendingSends({ agentId, profile, sessionId, isStreaming, messages, onThreadChanged }: Args): PendingSends {
  const q = profileQuery(profile);
  const actions = useActivityActions();
  const scope = `${agentId}${q}`;
  // The list as last read, with the expert it was read for: another expert's never shows.
  const [state, setState] = useState<{ scope: string; sends: PendingSend[] } | null>(null);
  const sends = state?.scope === scope ? state.sends : NONE;
  const [locals, setLocals] = useState<Record<string, SendLocal>>({});
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  const busy = useRef(new Set<string>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const changed = useRef(onThreadChanged);
  changed.current = onThreadChanged;

  const read = async (): Promise<void> => {
    if ((unsupported.get(agentId) ?? 0) > Date.now()) return;
    try {
      const res = await apiFetch<{ sends: PendingSend[] | null }>(pendingSendsPath(agentId, q));
      if (res.sends === null) return void unsupported.set(agentId, Date.now() + UNSUPPORTED_MS);
      if (scopeRef.current !== scope) return;
      setState({ scope, sends: res.sends });
      setLocals(localsAfterRead);
    } catch {
      // Unreadable right now: what is on screen stays, the next moment reads again.
    }
  };
  const readRef = useRef(read);
  readRef.current = read;

  const request = useCallback(() => {
    if (timer.current) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      void readRef.current();
    }, COALESCE_MS);
  }, []);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
    },
    []
  );

  // A conversation opens.
  useEffect(() => request(), [request, scope, sessionId]);

  // A turn ends.
  const wasStreaming = useRef(isStreaming);
  useEffect(() => {
    if (wasStreaming.current && !isStreaming) request();
    wasStreaming.current = isStreaming;
  }, [isStreaming, request]);

  // A card of the turn passes its deadline, or was refused as no longer waiting (409).
  const { nextDeadline, expired } = useMemo(() => turnCardSignals(messages.flatMap((m) => m.approvals ?? []), Date.now()), [messages]);
  useEffect(() => {
    if (nextDeadline === null) return;
    const t = setTimeout(() => request(), Math.max(0, nextDeadline - Date.now()) + AFTER_DEADLINE_MS);
    return () => clearTimeout(t);
  }, [nextDeadline, request]);
  const seenExpired = useRef(expired);
  useEffect(() => {
    if (expired > seenExpired.current) request();
    seenExpired.current = expired;
  }, [expired, request]);

  // What still waits shows outside the conversation too (bell, banner, the rail's row).
  useEffect(() => {
    if (state?.scope !== scope) return;
    const now = Date.now();
    actions?.held(agentId, profile, heldApprovals(sends, agentId, profile, now));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actions, state, scope]);

  const answer = useCallback(
    (send: PendingSend, choice: SendChoice) => {
      // One answer at a time per send: a second click does nothing.
      if (busy.current.has(send.id)) return;
      busy.current.add(send.id);
      setLocals((l) => ({ ...l, [send.id]: { phase: "sending", choice } }));
      void fetch(pendingSendsPath(agentId, "", send.id), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          choice,
          profile: profile ?? undefined,
          ...(choice === "deny" ? {} : { fingerprint: send.fingerprint }),
          ...(choice === "always" ? { routine: send.routine?.job, consigneSha256: send.routine?.consigneSha256, recipients: send.blocked, channel: send.channel } : {}),
        }),
      })
        .then(async (res) => answerOutcome(res.status, await res.json().catch(() => null)), () => answerOutcome(null, null))
        .then((o) => {
          busy.current.delete(send.id);
          if (scopeRef.current !== scope) return;
          setState((st) => (st ? { ...st, sends: applyOutcome(st.sends, send.id, o) } : st));
          setLocals((l) => ({ ...l, [send.id]: localAfter(o, choice) }));
          if (o.kind === "settled" && o.inThread) changed.current();
          // A retry changes nothing on the instance; every other outcome is read back.
          if (o.kind !== "retry") request();
        });
    },
    [agentId, profile, scope, request]
  );

  const lastUserAt = useMemo(() => messages.findLast((m) => m.role === "user" && m.at != null)?.at ?? null, [messages]);
  const known = useMemo(() => sends.filter((s) => s.sessionId === sessionId), [sends, sessionId]);
  const cards = useMemo(
    () => threadSends(sends, sessionId, lastUserAt, new Set(Object.keys(locals)), Date.now()).map((send) => ({ send, local: locals[send.id] })),
    [sends, sessionId, lastUserAt, locals]
  );
  return { cards, known, answer, recheck: request };
}
