"use client";

import { useState } from "react";
import { Loader2, ShieldCheck } from "lucide-react";
import { usePendingApprovals } from "@/components/activity/ActivityProvider";
import { ExpertAvatar } from "@/components/experts/ExpertAvatar";
import { useExpertsContext } from "@/components/experts/ExpertsProvider";
import { expertKey } from "@/lib/activity";
import { offeredAlways, timeLeft, type ApprovalChoice } from "@/lib/approval";
import { expertDisplayName } from "@/lib/experts";
import { relativeFr } from "@/lib/fr-dates";
import { pendingLine, type PendingApproval } from "@/lib/pending-approvals";
import { cn } from "@/lib/utils";

/** The expert's face and name for a request, as the menu shows them. */
export function useApprovalFace() {
  const { experts } = useExpertsContext();
  return (p: Pick<PendingApproval, "agentId" | "profile">) => {
    const e = experts.find((x) => expertKey(x.agentId, x.profileId) === expertKey(p.agentId, p.profile));
    return { displayName: e?.displayName ?? (p.profile ? expertDisplayName(p.profile) : "Expert"), photoUrl: e?.photoUrl ?? null, gateway: null };
  };
}

/**
 * One request waiting for a yes: who asks, what, the time left, Accepter / Voir / Refuser. The same in the
 * bell and on the page « Tout voir » opens; `large` is the page's.
 */
export function ApprovalRow({ p, large = false }: { p: PendingApproval; large?: boolean }) {
  const approvals = usePendingApprovals();
  const face = useApprovalFace();
  const [busy, setBusy] = useState(false);
  const who = face(p);
  const always = offeredAlways(p.message, p.choices);
  const answer = async (choice: ApprovalChoice) => {
    setBusy(true);
    await approvals.answer(p, choice);
    setBusy(false);
  };
  const left = timeLeft(p.expiresAt, Date.now());
  return (
    <div className={cn("flex items-start gap-3 rounded-xl", large ? "border border-line bg-surface p-4" : "bg-tint/60 px-2.5 py-2.5")}>
      <span className="relative mt-0.5 shrink-0">
        <ExpertAvatar expert={who} size={large ? "md" : "sm"} />
        <span className="absolute -bottom-1 -right-1.5 grid size-5 place-items-center rounded-full bg-brand text-on-brand ring-2 ring-surface" title="Accord demandé">
          <ShieldCheck className="size-3" strokeWidth={2.2} />
        </span>
      </span>
      <span className="min-w-0 grow">
        <span className="flex items-baseline gap-2">
          <span className={cn("min-w-0 grow font-semibold leading-snug text-ink", large ? "text-[15px]" : "text-[13.5px]")}>{who.displayName} attend votre accord</span>
          <span className="shrink-0 text-[11.5px] text-ink-3">{relativeFr(p.askedAt)}</span>
        </span>
        <span className={cn("mt-0.5 block leading-snug [overflow-wrap:anywhere]", large ? "text-[14px] text-ink-2" : "line-clamp-2 text-[12.5px] text-ink-3")}>{pendingLine(p.message)}</span>
        {left && <span className={cn("mt-1 block text-[12px]", left.soon ? "font-semibold text-amber-700 dark:text-amber-300" : "text-ink-3")}>{left.text}</span>}
        <span className="mt-2 flex flex-wrap gap-1.5">
          {/* A parked send leaves for real: answered on its card, where the whole e-mail shows. */}
          {!p.sendId && (
            <button type="button" disabled={busy} onClick={() => void answer("once")} className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-brand px-3.5 text-[13px] font-semibold text-on-brand disabled:opacity-60 pointer-coarse:min-h-11">
              {busy && <Loader2 className="size-3.5 animate-spin" />}
              Accepter
            </button>
          )}
          {/* Once for all, as on the card in the conversation (Leslie, 08/12: « pour ne pas l'avoir en plusieurs fois »). */}
          {!p.sendId && always && (
            <button type="button" disabled={busy} onClick={() => void answer("always")} className="inline-flex min-h-9 items-center rounded-full border border-line bg-surface px-3.5 text-[13px] font-semibold text-ink hover:bg-soft disabled:opacity-60 pointer-coarse:min-h-11">
              {always}
            </button>
          )}
          {p.sessionId && (
            <button type="button" onClick={() => approvals.open(p)} className="inline-flex min-h-9 items-center rounded-full border border-line bg-surface px-3.5 text-[13px] font-semibold text-ink hover:bg-soft pointer-coarse:min-h-11">
              Voir
            </button>
          )}
          {!p.sendId && (
            <button type="button" disabled={busy} onClick={() => void answer("deny")} className="inline-flex min-h-9 items-center rounded-full px-3 text-[13px] font-semibold text-ink-3 hover:text-ink disabled:opacity-60 pointer-coarse:min-h-11">
              Refuser
            </button>
          )}
        </span>
      </span>
    </div>
  );
}
