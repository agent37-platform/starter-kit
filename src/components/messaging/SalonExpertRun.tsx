"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, RotateCcw } from "lucide-react";
import { useChat } from "@/components/chat/useChat";
import { ChatMessages } from "@/components/chat/ChatMessages";
import { ThreadOnlyChat } from "@/components/chat/ChatProvider";
import { agentTabPath } from "@/lib/expert-tabs";
import { cleanUserMessage } from "@/lib/chat-errors";
import { keepSession, salonAnswer, sessionFor, turnOf, type SalonRun } from "@/lib/salon-runs";
import type { Expert } from "@/lib/types";

// My request to one of my Experts in a salon, run in its own chat (salon-runs): the same bubbles as a conversation
// (steps live, cards, files, approvals), under my message. Its final answer is posted in the salon, then this goes.

interface Props {
  run: SalonRun;
  expert: Expert;
  /** The run's state changed (sent, its conversation, posted): kept on this device. */
  onUpdate: (run: SalonRun) => void;
  /** Posts the answer in the salon from the Expert; true once the relay took it. */
  onAnswer: (run: SalonRun, text: string) => Promise<boolean>;
  onDrop: (run: SalonRun) => void;
}

export function SalonExpertRun(p: Props) {
  // State, not a memo: the conversation made by the first request shows « Continuer en conversation » right away.
  const [session, setSession] = useState(() => sessionFor(p.run.salon, p.run.profileId));
  const runRef = useRef(p.run);
  runRef.current = p.run;
  const { messages, isStreaming, loadingHistory, error, send } = useChat({
    agentId: p.run.agentId,
    profile: p.run.profileId,
    sessionId: session,
    onSessionCreated: (id) => {
      keepSession(p.run.salon, p.run.profileId, id);
      setSession(id);
    },
  });

  // Sent once, after the conversation's past is read (else the read would cover the new turn). In a timer cleared
  // on cleanup: React's double mount in development would otherwise stop the first send and skip the second.
  const sending = useRef(false);
  useEffect(() => {
    if (p.run.sent || loadingHistory || sending.current) return;
    const t = setTimeout(() => {
      sending.current = true;
      send(p.run.prompt);
      p.onUpdate({ ...runRef.current, sent: true });
    }, 0);
    return () => clearTimeout(t);
  }, [p, loadingHistory, send]);

  // This request's turn: after its own message, up to the next one (never the answer to another question).
  const turn = useMemo(() => turnOf(messages, p.run.prompt, cleanUserMessage), [messages, p.run.prompt]);
  const answer = turn.findLast((m) => m.role === "assistant")?.content ?? "";

  // The relay down: tried again a minute later, not at every render.
  const posting = useRef(false);
  const failedAt = useRef(0);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!p.run.sent || p.run.posted || isStreaming || loadingHistory || !answer.trim() || posting.current) return;
    if (Date.now() - failedAt.current < 60_000) return;
    const text = salonAnswer(answer);
    // A finished turn with nothing for the salon (only a card): dropped, else the next request to this Expert waits.
    if (!text) {
      p.onDrop(runRef.current);
      return;
    }
    posting.current = true;
    void p.onAnswer(runRef.current, text).then((ok) => {
      posting.current = false;
      if (ok) p.onDrop(runRef.current);
      else {
        failedAt.current = Date.now();
        setTimeout(() => setRetry((n) => n + 1), 60_000);
      }
    });
  }, [p, isStreaming, loadingHistory, answer, retry]);

  const open = session ? `${agentTabPath(p.run.agentId, "chat", p.run.profileId)}?session=${encodeURIComponent(session)}` : null;
  const name = p.expert.displayName;
  return (
    <li className="mt-4 list-none" aria-live="polite">
      <ThreadOnlyChat agentId={p.run.agentId} profile={p.run.profileId} sessionId={session}>
        <div>
          <ChatMessages messages={turn.length ? turn : [{ id: `wait-${p.run.asked}`, role: "assistant", content: "" }]} isStreaming={isStreaming || !p.run.sent || turn.length === 0} face={p.expert} driveFolder={p.expert.driveFolder ?? null} />
        </div>
      </ThreadOnlyChat>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 pl-10 text-[12.5px] text-ink-3">
        {error && (
          <>
            <span role="alert" className="text-danger">{error}</span>
            <button type="button" onClick={() => send(p.run.prompt)} className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold text-brand-ink hover:bg-soft">
              <RotateCcw className="size-3.5" />Relancer
            </button>
          </>
        )}
        {open && (
          <Link href={open} className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold text-ink-2 hover:bg-soft hover:text-ink">
            Continuer avec {name} en conversation<ArrowUpRight className="size-3.5" />
          </Link>
        )}
      </div>
    </li>
  );
}
