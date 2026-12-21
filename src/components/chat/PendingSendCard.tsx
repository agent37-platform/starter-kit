"use client";

import { useCoffretMode } from "@/components/noel/useCoffret";
import { useEffect, useState } from "react";
import { Clock, Loader2, RotateCcw } from "lucide-react";
import { timeLeft } from "@/lib/approval";
import { checkRecipient } from "@/lib/routine-sends";
import { alwaysOffer, cardOf, type PendingSend, type SendCardState, type SendChoice, type SendLocal } from "@/lib/pending-sends";
import { cn } from "@/lib/utils";
import { ApprovalFrame, approvalButton } from "./ApprovalCard";

const CLOSED: Record<Exclude<SendCardState, "pending" | "sending">, string> = {
  running: "Envoi en cours…",
  done: "Envoyé.",
  denied: "Vous avez refusé : rien n’a été envoyé.",
  failed: "L’envoi a échoué : rien n’est parti.",
  interrupted: "Envoi interrompu : vérifiez s’il est parti avant de le redemander.",
  expired: "Demande expirée : rien n’a été envoyé.",
};

// A send the expert parked after its card ran out: it leaves as shown when the member says yes, even days later.
export function PendingSendCard({
  send,
  local,
  onAnswer,
  onRecheck,
  agentId,
}: {
  send: PendingSend;
  /** The instance whose drive holds the e-mail's HTML copy. */
  agentId?: string;
  local?: SendLocal;
  onAnswer: (send: PendingSend, choice: SendChoice) => void;
  /** Reads the list again, after an answer that could not be confirmed. */
  onRecheck: () => void;
}) {
  const [ticks, tick] = useState(0);
  useEffect(() => {
    if (send.status !== "pending") return;
    // Every minute for the time left, and once more right at the deadline (a timer holds 24 days at most).
    const t = setTimeout(() => tick((n) => n + 1), Math.min(60_000, Math.max(0, send.expiresAt - Date.now()) + 50));
    return () => clearTimeout(t);
  }, [send.status, send.expiresAt, ticks]);
  const now = Date.now();
  const { state, clickable, note, recheck } = cardOf(send, local, now);
  const waiting = state === "pending" || state === "sending";
  const tu = useCoffretMode();
  const left = state === "pending" ? timeLeft(send.expiresAt, now) : null;
  const always = alwaysOffer(send, (r) => "value" in checkRecipient(r));
  const spin = (choice: SendChoice) => (state === "sending" && local?.choice === choice ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null);

  return (
    <ApprovalFrame label={tu ? "Envoi en attente de ton accord" : "Envoi en attente de votre accord"} title={tu ? (waiting ? "Envoi en attente de ton accord" : "Envoi soumis à ton accord") : waiting ? "Envoi en attente de votre accord" : "Envoi soumis à votre accord"} message={send.message} agentId={agentId}>
      {waiting && always && (
        <div className="mt-3 rounded-xl bg-soft px-3 py-2.5 text-[13px] text-ink-2">
          <p>
            Mis de côté par la routine{always.routine ? ` « ${always.routine} »` : ""}. « Toujours » l’autorise à écrire seule à{" "}
            {always.recipients.length > 1 ? "ces destinataires" : "ce destinataire"}, sans vous redemander :
          </p>
          <ul className="mt-1.5 flex flex-wrap gap-1.5">
            {always.recipients.map((r) => (
              <li key={r} className="rounded-full border border-line bg-surface px-2 py-0.5 text-xs text-ink [overflow-wrap:anywhere]">
                {r}
              </li>
            ))}
          </ul>
        </div>
      )}
      {waiting ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" disabled={!clickable} onClick={() => onAnswer(send, "once")} className={cn(approvalButton, "border-brand bg-brand text-on-brand hover:bg-brand/90")}>
            {spin("once")}
            {always ? "Envoyer cette fois" : "Envoyer"}
          </button>
          {always && (
            <button type="button" disabled={!clickable} onClick={() => onAnswer(send, "always")} className={cn(approvalButton, "border-brand/40 bg-surface text-ink hover:bg-tint/40")}>
              {spin("always")}
              Toujours autoriser cette routine
            </button>
          )}
          <button type="button" disabled={!clickable} onClick={() => onAnswer(send, "deny")} className={cn(approvalButton, "border-line bg-surface text-ink hover:bg-soft")}>
            {spin("deny")}
            Ne pas envoyer
          </button>
          {recheck && (
            <button type="button" onClick={onRecheck} className={cn(approvalButton, "border-transparent text-ink-2 hover:bg-soft")}>
              <RotateCcw className="mr-2 h-4 w-4" />
              Vérifier
            </button>
          )}
        </div>
      ) : (
        <p role="status" className={cn("mt-3 flex items-center gap-2 text-sm", state === "failed" || state === "interrupted" ? "font-semibold text-ko" : "text-ink-2")}>
          {state === "running" && <Loader2 className="h-4 w-4 shrink-0 animate-spin" />}
          {state === "done" && local?.choice === "always" ? "Envoyé. La routine écrira désormais seule à ces destinataires." : tu && state === "denied" ? "Tu as refusé : rien n’a été envoyé." : CLOSED[state]}
        </p>
      )}
      {state === "failed" && send.result && <p className="mt-1.5 whitespace-pre-wrap text-[13px] text-ink-2 [overflow-wrap:anywhere]">{send.result}</p>}
      {note && <p role="status" className="mt-2.5 whitespace-pre-wrap text-[13px] text-ink-2 [overflow-wrap:anywhere]">{note}</p>}
      {left && (
        <p role="timer" className={cn("mt-2.5 flex items-center gap-1.5 text-[13px]", left.soon ? "font-semibold text-amber-700 dark:text-amber-300" : "text-ink-3")}>
          <Clock className="size-3.5 shrink-0" />
          {left.text}
        </p>
      )}
    </ApprovalFrame>
  );
}
