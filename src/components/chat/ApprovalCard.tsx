"use client";

import { useCoffretMode } from "@/components/noel/useCoffret";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { AlertTriangle, Ban, Check, ChevronDown, ChevronUp, Clock, Loader2, Paperclip, RotateCcw, ShieldCheck } from "lucide-react";
import { alwaysLabel, approvalKind, isOpen, standingLabel, timeLeft, type ApprovalChoice, type ApprovalKind, type ApprovalRequest } from "@/lib/approval";
import { boldRuns, mailPreview } from "@/lib/mail-preview";
import { cn } from "@/lib/utils";
import { MailFrame } from "./MailFrame";

// Buttons and closing line by what the card asks: « Envoyer » means nothing for a routine (Leslie, 02/12).
const WORDS: Record<ApprovalKind, { yes: string; always: string | null; done: Record<ApprovalChoice, string>; expired: string }> = {
  send: {
    yes: "Envoyer",
    always: alwaysLabel("send"),
    done: {
      once: "Envoyé : l’Expert poursuit.",
      always: "Autorisé pour ce destinataire : l’Expert ne redemandera plus.",
      deny: "Annulé : l’Expert n’a rien envoyé.",
    },
    expired: "Demande expirée : l’Expert n’a rien envoyé.",
  },
  routine: {
    yes: "Autoriser",
    always: null,
    done: {
      once: "Autorisé : la routine enverra seule, sans vous redemander.",
      always: "Autorisé : la routine enverra seule, sans vous redemander.",
      deny: "Refusé : rien n’a changé.",
    },
    expired: "Demande expirée : rien n’a changé.",
  },
  delete: {
    yes: "Supprimer",
    always: null,
    done: {
      once: "Autorisé : l’Expert supprime.",
      always: "Autorisé : l’Expert supprime.",
      deny: "Annulé : rien n’a été supprimé.",
    },
    expired: "Demande expirée : rien n’a été supprimé.",
  },
  action: {
    yes: "Autoriser",
    always: alwaysLabel("action"),
    done: {
      once: "Autorisé : l’Expert poursuit.",
      always: "Autorisé : l’Expert ne redemandera plus pour cette action.",
      deny: "Annulé : l’Expert n’a rien fait.",
    },
    expired: "Demande expirée : l’Expert n’a rien fait.",
  },
};

// The request in one line: an e-mail by its subject, anything else by its first line.
function firstLine(message: string): string {
  const mail = mailPreview(message);
  if (mail?.subject) return `E-mail « ${mail.subject} »`;
  return message.split("\n").find((l) => l.trim())?.trim() ?? message;
}

export const approvalButton = "inline-flex min-h-11 items-center justify-center rounded-xl border px-3.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30 disabled:opacity-50";

// What both cards show: the title and the request, the e-mail laid out as it will leave. The message is the
// model's text: rendered as text only.
export function ApprovalFrame({ label, title, message, agentId, children }: {
  label: string;
  title: string;
  message: string;
  /** The instance whose drive holds the e-mail's HTML copy; without it, the text preview only. */
  agentId?: string;
  children: ReactNode;
}) {
  const mail = mailPreview(message);
  const [noFrame, setNoFrame] = useState(false);
  const missing = useCallback(() => setNoFrame(true), []);
  const framePath = mail?.html && agentId && !noFrame ? mail.html : null;
  return (
    <div role="group" aria-label={label} className="my-3 rounded-2xl border border-brand/30 bg-tint p-4">
      <p className="flex items-center gap-2 text-sm font-semibold text-brand">
        <ShieldCheck className="h-4 w-4 shrink-0" /> {title}
      </p>
      {mail ? (
        // The e-mail as it will leave (Leslie, 19/11), so the member checks it before saying yes.
        <div className="mt-3 overflow-hidden rounded-xl border border-line bg-surface text-[14px]">
          {mail.doubts && (
            <p className="flex items-start gap-2 border-b border-line bg-amber-50 px-3.5 py-2 text-[13px] text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />À vérifier : {mail.doubts}
            </p>
          )}
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-b border-line px-3.5 py-2.5 [overflow-wrap:anywhere]">
            <dt className="text-ink-3">À</dt>
            <dd className="text-ink">{mail.to.join(", ")}</dd>
            {mail.cc.length > 0 && (
              <>
                <dt className="text-ink-3">Cc</dt>
                <dd className="text-ink">{mail.cc.join(", ")}</dd>
              </>
            )}
            {mail.bcc.length > 0 && (
              <>
                <dt className="text-ink-3">Cci</dt>
                <dd className="text-ink">{mail.bcc.join(", ")}</dd>
              </>
            )}
            {mail.subject && (
              <>
                <dt className="text-ink-3">Objet</dt>
                <dd className="font-semibold text-ink">{mail.subject}</dd>
              </>
            )}
          </dl>
          {framePath ? (
            <MailFrame agentId={agentId!} path={framePath} onMissing={missing} />
          ) : (
            mail.body && <p className="max-h-96 overflow-y-auto whitespace-pre-wrap px-3.5 py-3 leading-relaxed text-ink [overflow-wrap:anywhere]">{boldRuns(mail.body).map((r, i) => (r.bold ? <strong key={i} className="font-semibold">{r.text}</strong> : r.text))}</p>
          )}
          {mail.attachments.length > 0 && (
            <ul aria-label="Pièces jointes" className="flex flex-wrap gap-1.5 border-t border-line px-3.5 py-2.5">
              {mail.attachments.map((a) => (
                <li key={a} className="inline-flex items-center gap-1.5 rounded-full bg-soft px-2.5 py-1 text-[12.5px] text-ink-2">
                  <Paperclip className="size-3" />
                  {a}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <p className="mt-2 whitespace-pre-wrap text-[15px] text-ink [overflow-wrap:anywhere]">{message}</p>
      )}
      {children}
    </div>
  );
}

// An action the expert holds until the member says yes.
export function ApprovalCard({
  approval,
  onAnswer,
  onModify,
  onRetry,
  agentId,
}: {
  approval: ApprovalRequest;
  /** The instance whose drive holds the e-mail's HTML copy. */
  agentId?: string;
  onAnswer: (choice: ApprovalChoice) => void;
  onModify: () => void;
  /** Sends the same request again, once this one has expired. */
  onRetry?: () => void;
}) {
  const [, tick] = useState(0);
  const [unfolded, setUnfolded] = useState(false);
  const tu = useCoffretMode();
  useEffect(() => {
    if (approval.state !== "pending") return;
    // Every 15 s for the minutes left, and once more right at the deadline.
    const t = setTimeout(() => tick((n) => n + 1), Math.min(15_000, Math.max(0, approval.expiresAt - Date.now()) + 50));
    return () => clearTimeout(t);
  }, [approval.state, approval.expiresAt]);
  const open = isOpen(approval);
  const sending = approval.state === "sending";
  const expired = approval.state === "expired" || (approval.state === "pending" && !open);
  const left = open && !approval.auto ? timeLeft(approval.expiresAt, Date.now()) : null;
  const words = WORDS[approvalKind(approval.message)];

  // Once answered, the card folds to one line; a click shows again what was agreed.
  const answered = approval.state === "answered";
  if (approval.state === "replaced") {
    // The member wrote while it waited (yelema-hermes L14): nothing left, the expert asks again if it still holds.
    return (
      <p className="my-1.5 flex min-w-0 items-center gap-2 text-[13px] text-ink-3" title={firstLine(approval.message)}>
        <Ban className="size-3.5 shrink-0" aria-hidden />
        <span className="shrink-0 font-semibold">Remplacée par votre message</span>
        <span className="min-w-0 truncate">rien n’est parti</span>
      </p>
    );
  }
  if (answered && !unfolded) {
    const denied = approval.choice === "deny";
    const request = standingLabel(firstLine(approval.message));
    return (
      <button
        type="button"
        onClick={() => setUnfolded(true)}
        aria-expanded={false}
        title={request}
        className="my-1.5 flex w-full min-w-0 items-center gap-2 rounded-lg text-left text-[13px] text-ink-3 hover:text-ink-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30"
      >
        {denied ? <Ban className="size-3.5 shrink-0" aria-hidden /> : <Check className="size-3.5 shrink-0 text-ok" aria-hidden />}
        <span className="shrink-0 font-semibold">{denied ? "Refusé" : approval.choice === "always" ? "Toujours autorisé" : "Accordé"}</span>
        <span className="min-w-0 truncate">{request}</span>
        <ChevronDown className="ml-auto size-3.5 shrink-0" aria-label="Revoir la demande" />
      </button>
    );
  }

  return (
    <ApprovalFrame label="Accord demandé" title={tu ? "Ton accord avant d’agir" : "Votre accord avant d’agir"} message={approval.message} agentId={agentId}>
      {approval.auto && approval.state !== "pending" ? (
        <p className="mt-3 flex items-center gap-2 text-sm text-ink-2">
          {approval.state === "sending" && <Loader2 className="h-4 w-4 animate-spin" />}
          {approval.state === "expired" ? words.expired : "Accord donné depuis Envoyer."}
        </p>
      ) : answered ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-ink-2">{words.done[approval.choice ?? "once"]}</p>
          <button type="button" onClick={() => setUnfolded(false)} aria-expanded className="inline-flex items-center gap-1 text-[13px] text-ink-3 hover:text-ink-2">
            <ChevronUp className="size-3.5" aria-hidden />
            Replier
          </button>
        </div>
      ) : expired ? (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <p className="text-sm text-ink-3">{words.expired}</p>
          {onRetry && (
            <button type="button" onClick={onRetry} className={cn(approvalButton, "border-brand bg-brand text-on-brand hover:bg-brand/90")}>
              <RotateCcw className="mr-2 h-4 w-4" />
              Redemander
            </button>
          )}
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" disabled={sending} onClick={() => onAnswer("once")} className={cn(approvalButton, "border-brand bg-brand text-on-brand hover:bg-brand/90")}>
            {sending && approval.choice === "once" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            {words.yes}
          </button>
          {words.always && approval.choices.includes("always") && (
            <button type="button" disabled={sending} onClick={() => onAnswer("always")} className={cn(approvalButton, "border-line bg-surface text-ink hover:bg-soft")}>
              {words.always}
            </button>
          )}
          <button type="button" disabled={sending} onClick={onModify} className={cn(approvalButton, "border-line bg-surface text-ink hover:bg-soft")}>
            Modifier
          </button>
          <button type="button" disabled={sending} onClick={() => onAnswer("deny")} className={cn(approvalButton, "border-transparent text-ink-2 hover:bg-soft")}>
            Annuler
          </button>
        </div>
      )}
      {left && !sending && (
        <p role="timer" className={cn("mt-2.5 flex items-center gap-1.5 text-[13px]", left.soon ? "font-semibold text-amber-700 dark:text-amber-300" : "text-ink-3")}>
          <Clock className="size-3.5 shrink-0" />
          {left.text}
        </p>
      )}
    </ApprovalFrame>
  );
}
