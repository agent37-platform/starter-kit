"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight, ShieldCheck, X } from "lucide-react";
import { toast } from "sonner";
import { keepAccord, useAccords } from "@/components/approvals/useAccords";
import { afterKept, revokedLabels } from "@/lib/accords";
import type { ApprovalRequest } from "@/lib/approval";
import { standingApprovals, standingLabel } from "@/lib/approval";

/** The history page, opened on one expert. */
export const accordsHref = (profile: string | null) => `/a-valider?onglet=historique${profile ? `&expert=${encodeURIComponent(profile)}` : ""}`;

// « Toujours » given on a card, kept in sight just above the bar: one line per action, the oldest folded
// behind « N autres » (OpenBot's « allowed in this conversation », Leslie 03/12). « Ne plus autoriser » asks
// first, then the line goes and the answer is kept in the history (Leslie, 10/12: « Retirer » read as « masquer »).
export function ApprovalAllowances({
  agentId,
  profile,
  expertName,
  messages,
  onRevoke,
}: {
  agentId: string;
  profile: string | null;
  expertName: string;
  messages: readonly { approvals?: readonly ApprovalRequest[] }[];
  onRevoke: (line: string) => void;
}) {
  const { accords } = useAccords(agentId);
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const [asking, setAsking] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const lines = useMemo(() => {
    const revoked = new Set([...revokedLabels(accords ?? [], profile), ...gone]);
    return standingApprovals(messages, revoked);
  }, [accords, profile, gone, messages]);
  if (!lines.length) return null;
  const shown = open ? lines : lines.slice(0, 1);

  const revoke = (line: string) => {
    setAsking(null);
    void afterKept(
      keepAccord(agentId, profile, line, "revoked"),
      () => {
        setGone((g) => new Set([...g, line]));
        onRevoke(line);
        toast.success(`Autorisation retirée. ${expertName} vous redemandera.`);
      },
      () => toast.error("Le retrait n’a pas été enregistré. Réessayez.")
    );
  };

  return (
    <div className="mb-2 space-y-1.5" data-allowances>
      {shown.map((line) => (
        <div key={line} className="relative flex items-center gap-2 rounded-xl border border-line bg-soft px-3 py-2 text-[13px] text-ink-2">
          <ShieldCheck className="size-4 shrink-0 text-ok" />
          <span className="min-w-0 flex-1 truncate">
            <span className="font-semibold text-ink">{standingLabel(line)}</span>
            <span className="max-sm:hidden"> : sans vous redemander</span>
          </span>
          <button type="button" onClick={() => setAsking(asking === line ? null : line)} className="shrink-0 font-semibold text-brand hover:underline pointer-coarse:min-h-11">
            Ne plus autoriser
          </button>
          {asking === line && (
            <div role="dialog" aria-label="Ne plus autoriser ?" className="absolute bottom-[calc(100%+8px)] right-0 z-30 w-[340px] max-w-[calc(100vw-24px)] rounded-2xl border border-line bg-surface p-4 shadow-xl max-sm:left-0 max-sm:w-auto" data-revoke-confirm>
              <p className="text-[15px] font-bold text-ink">Ne plus autoriser ?</p>
              <p className="mt-1.5 text-[13px] leading-relaxed text-ink-2">
                {expertName} vous redemandera avant : {standingLabel(line)}. Vous pourrez de nouveau dire « Toujours » sur sa prochaine demande.
              </p>
              <div className="mt-3.5 flex justify-end gap-2">
                <button type="button" onClick={() => setAsking(null)} className="h-9 rounded-full border border-line bg-surface px-3.5 text-[13.5px] font-semibold text-ink hover:bg-soft pointer-coarse:h-11">
                  Annuler
                </button>
                <button type="button" onClick={() => revoke(line)} className="h-9 rounded-full bg-red-700 px-3.5 text-[13.5px] font-semibold text-white hover:bg-red-800 pointer-coarse:h-11">
                  Ne plus autoriser
                </button>
              </div>
            </div>
          )}
        </div>
      ))}
      <div className="flex items-center justify-between gap-2 px-1 text-[12px] font-semibold">
        {lines.length > 1 ? (
          <button type="button" onClick={() => setOpen(!open)} className="flex items-center gap-1 text-ink-3 hover:text-ink">
            {open ? <><X className="size-3" /> Replier</> : `+ ${lines.length - 1} autre${lines.length > 2 ? "s" : ""}`}
          </button>
        ) : (
          <span />
        )}
        <Link href={accordsHref(profile)} className="inline-flex items-center gap-0.5 text-brand hover:underline" data-accords-link>
          Voir les accords de {expertName}
          <ChevronRight className="size-3.5" />
        </Link>
      </div>
    </div>
  );
}
