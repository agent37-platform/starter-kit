"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, ClipboardCheck, ExternalLink, Loader2, MessageCircleQuestion } from "lucide-react";
import { useATraiter } from "@/components/a-traiter/ATraiterProvider";
import { noteReply } from "@/components/a-traiter/reply";
import { useApprovalFace } from "@/components/approvals/ApprovalRow";
import { ExpertAvatar } from "@/components/experts/ExpertAvatar";
import { actionsOf, answerDraft, dueText, MAX_NOTE, SOURCE_LABEL, type InboxAction, type InboxItem, type InboxKind } from "@/lib/a-traiter";
import { agentTabPath } from "@/lib/expert-tabs";
import { relativeFr } from "@/lib/fr-dates";
import { cn } from "@/lib/utils";

const KIND_ICON: Record<InboxKind, typeof Bell> = { prevenir: Bell, demander: MessageCircleQuestion, valider: ClipboardCheck };
const LABEL: Record<InboxAction, string> = { repondre: "Répondre", ouvrir: "Ouvrir la conversation", lien: "Ouvrir", fait: "C’est noté", accepter: "Accepter", corriger: "Corriger", ignorer: "Ignorer" };
const PRIMARY = "inline-flex min-h-9 items-center gap-1.5 rounded-full bg-brand px-3.5 text-[13px] font-semibold text-on-brand disabled:opacity-60 pointer-coarse:min-h-11";
const SECONDARY = "inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-[13px] font-semibold text-ink hover:bg-soft disabled:opacity-60 pointer-coarse:min-h-11";
const QUIET = "inline-flex min-h-9 items-center rounded-full px-3 text-[13px] font-semibold text-ink-3 hover:text-ink disabled:opacity-60 pointer-coarse:min-h-11";

/** One item: who, what, by when, and its buttons. An answer opens the conversation with it ready to send, and closes the item once sent. */
export function InboxRow({ item, now }: { item: InboxItem; now: number }) {
  const router = useRouter();
  const { close } = useATraiter();
  const who = useApprovalFace()({ agentId: item.agentId, profile: item.profile });
  const [writing, setWriting] = useState<"repondre" | "corriger" | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const Icon = KIND_ICON[item.kind];
  const due = dueText(item.dueAt, now);

  const chat = (sessionId: string | null, draft?: string) => {
    const q = new URLSearchParams();
    if (sessionId) q.set("session", sessionId);
    if (draft) q.set("q", draft);
    router.push(`${agentTabPath(item.agentId, "chat", item.profile)}${q.size ? `?${q.toString()}` : ""}`);
  };
  const act = async (a: InboxAction) => {
    if (a === "repondre" || a === "corriger") return setWriting(a);
    if (a === "ouvrir") return chat(item.sessionId);
    if (a === "lien") return item.link?.startsWith("/") ? router.push(item.link) : undefined;
    setBusy(true);
    await close(item, a === "ignorer" ? "ignore" : "traite", a === "accepter" ? { decision: "accepte" } : undefined);
    setBusy(false);
  };
  // The item closes once the chat has sent the answer (lib/a-traiter-reply), not on this click.
  const send = () => {
    const answer = text.trim();
    if (!answer) return;
    const draft = answerDraft(item, answer);
    noteReply({ agentId: item.agentId, profile: item.profile, itemId: item.id, sessionId: item.sessionId, title: item.title, at: Date.now(),
      ...(writing === "corriger" ? { decision: "renvoye" as const, note: answer.slice(0, MAX_NOTE) } : {}) });
    chat(draft.sessionId, draft.text);
  };

  return (
    <div className="flex items-start gap-3 rounded-xl border border-line bg-surface p-4" data-inbox-kind={item.kind}>
      <span className="relative mt-0.5 shrink-0">
        <ExpertAvatar expert={who} size="md" />
        <span className="absolute -bottom-1 -right-1.5 grid size-5 place-items-center rounded-full bg-brand text-on-brand ring-2 ring-surface">
          <Icon className="size-3" strokeWidth={2.2} />
        </span>
      </span>
      <span className="min-w-0 grow">
        <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="min-w-0 grow text-[15px] font-semibold leading-snug text-ink [overflow-wrap:anywhere]">{item.title}</span>
          {due && <span className={cn("shrink-0 text-[12px] font-semibold", due.late ? "text-ko" : "text-amber-700 dark:text-amber-300")}>{due.text}</span>}
        </span>
        <span className="mt-0.5 block text-[12.5px] text-ink-3">
          {who.displayName} · {SOURCE_LABEL[item.source]} · {relativeFr(item.createdAt, now)}
        </span>
        {item.detail && <span className="mt-1.5 line-clamp-4 block whitespace-pre-line text-[14px] leading-snug text-ink-2 [overflow-wrap:anywhere]">{item.detail}</span>}
        {writing ? (
          <form
            className="mt-3 flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
          >
            <textarea
              autoFocus
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={2000}
              rows={3}
              aria-label={writing === "corriger" ? "Votre correction" : "Votre réponse"}
              placeholder={writing === "corriger" ? "Ce qu’il faut changer" : "Votre réponse"}
              className="w-full resize-y rounded-xl border border-line bg-bg px-3 py-2 text-[14.5px] text-ink outline-none focus:border-brand"
            />
            <span className="flex flex-wrap gap-1.5">
              <button type="submit" disabled={busy || !text.trim()} className={PRIMARY}>
                {busy && <Loader2 className="size-3.5 animate-spin" />}
                Continuer dans la conversation
              </button>
              <button type="button" disabled={busy} onClick={() => setWriting(null)} className={QUIET}>
                Annuler
              </button>
            </span>
          </form>
        ) : (
          <span className="mt-2.5 flex flex-wrap gap-1.5">
            {actionsOf(item).map((a, n) =>
              a === "lien" && item.link && !item.link.startsWith("/") ? (
                <a key={a} href={item.link} target="_blank" rel="noopener noreferrer" className={SECONDARY}>
                  {LABEL[a]}
                  <ExternalLink className="size-3.5" />
                </a>
              ) : (
                <button key={a} type="button" disabled={busy} onClick={() => void act(a)} className={a === "ignorer" ? QUIET : n === 0 ? PRIMARY : SECONDARY}>
                  {busy && n === 0 && <Loader2 className="size-3.5 animate-spin" />}
                  {LABEL[a]}
                </button>
              )
            )}
          </span>
        )}
      </span>
    </div>
  );
}
