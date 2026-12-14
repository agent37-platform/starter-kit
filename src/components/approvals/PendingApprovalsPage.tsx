"use client";

import { useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { usePendingApprovals } from "@/components/activity/ActivityProvider";
import { ApprovalRow, useApprovalFace } from "@/components/approvals/ApprovalRow";
import { keepAccord, useAccords } from "@/components/approvals/useAccords";
import { useExpertsContext } from "@/components/experts/ExpertsProvider";
import { ExpertAvatar } from "@/components/experts/ExpertAvatar";
import { BackButton } from "@/components/ui/back-button";
import { Picker } from "@/components/ui/picker";
import { ACCORD_BADGE, accordByline, dayHeading, filterAccords, inForce, type Accord, type AccordFilter } from "@/lib/accords";
import { standingLabel } from "@/lib/approval";
import { cn } from "@/lib/utils";

const FILTERS: { value: AccordFilter; label: string }[] = [
  { value: "all", label: "Tout" },
  { value: "always", label: "Toujours" },
  { value: "once", label: "Une fois" },
  { value: "deny", label: "Refusés" },
  { value: "revoked", label: "Retirés" },
];

const BADGE: Record<Accord["choice"], string> = {
  always: "bg-ok-pale text-ok",
  once: "bg-tint text-brand-ink",
  deny: "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300",
  revoked: "bg-soft-2 text-ink-3",
};

// « Accords »: what the experts wait for (À valider, the bell's « Tout voir ») and everything already answered
// (Historique: the bell's « Accords », « Voir les accords de … » above a chat). No menu line (Leslie, 02/12 and 10/12).
export function PendingApprovalsPage() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { items } = usePendingApprovals();
  const tab = params.get("onglet") === "historique" ? "historique" : "a-valider";
  const go = (next: Record<string, string | null>) => {
    const q = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(next)) (v ? q.set(k, v) : q.delete(k));
    router.replace(`${pathname}${q.size ? `?${q.toString()}` : ""}`, { scroll: false });
  };
  return (
    <div className="mx-auto w-full max-w-[820px] px-4 pt-6 pb-28 sm:px-8">
      <BackButton label="Retour" onClick={() => router.back()} />
      <h1 className="mt-4 font-display text-[28px] font-bold tracking-tight text-ink sm:text-[32px]">Accords</h1>
      <div role="tablist" className="mt-4 flex gap-1 border-b border-line">
        {(
          [
            ["a-valider", "À valider"],
            ["historique", "Historique"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => go({ onglet: key === "historique" ? "historique" : null })}
            className={cn("-mb-px flex min-h-11 items-center gap-2 border-b-2 px-3.5 text-[14.5px] font-semibold", tab === key ? "border-brand text-ink" : "border-transparent text-ink-3 hover:text-ink")}
          >
            {label}
            {key === "a-valider" && items.length > 0 && <span className="grid h-[22px] min-w-[22px] place-items-center rounded-full bg-orange-600 px-1.5 text-[12px] text-white">{items.length}</span>}
          </button>
        ))}
      </div>
      {tab === "a-valider" ? (
        items.length === 0 ? (
          <div className="mt-10 flex flex-col items-center gap-3 text-center text-ink-3">
            <ShieldCheck className="size-8" strokeWidth={1.6} />
            <p className="text-[15px]">Rien à valider pour l’instant.</p>
          </div>
        ) : (
          <div className="mt-6 flex flex-col gap-3">
            {items.map((p) => (
              <ApprovalRow key={p.requestId} p={p} large />
            ))}
          </div>
        )
      ) : (
        <AccordsHistory expert={params.get("expert")} onExpert={(v) => go({ expert: v })} />
      )}
    </div>
  );
}

function AccordsHistory({ expert, onExpert }: { expert: string | null; onExpert: (profile: string | null) => void }) {
  const { experts } = useExpertsContext();
  const face = useApprovalFace();
  // A member has one instance: its experts share it.
  const agentId = experts[0]?.agentId ?? null;
  const { accords, failed } = useAccords(agentId);
  const [filter, setFilter] = useState<AccordFilter>("all");
  const [busy, setBusy] = useState<string | null>(null);
  const mine = useMemo(() => experts.filter((e) => e.agentId === agentId && e.profileId), [experts, agentId]);
  const shown = useMemo(() => filterAccords(accords ?? [], expert, filter), [accords, expert, filter]);
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const now = Date.now();

  const revoke = async (a: Accord) => {
    if (!agentId) return;
    setBusy(a.at);
    const ok = await keepAccord(agentId, a.profile, a.label, "revoked");
    setBusy(null);
    if (ok) toast.success(`Autorisation retirée. ${face({ agentId, profile: a.profile }).displayName} vous redemandera.`);
    else toast.error("Le retrait n’a pas été enregistré. Réessayez.");
  };

  const groups: { day: string; rows: Accord[] }[] = [];
  for (const a of shown) {
    const day = dayHeading(a.at, now, tz);
    if (groups.at(-1)?.day === day) groups.at(-1)!.rows.push(a);
    else groups.push({ day, rows: [a] });
  }

  return (
    <div className="mt-5" data-accords-history>
      <div className="flex flex-wrap items-center gap-2">
        <Picker
          label="Expert"
          placeholder="Tous les Experts"
          value={expert ?? ""}
          onChange={(v) => onExpert(v || null)}
          groups={[{ options: [{ value: "", label: "Tous les Experts" }, ...mine.map((e) => ({ value: e.profileId!, label: e.displayName }))] }]}
          className="font-semibold"
        />
        {FILTERS.map((f) => (
          <button
            key={f.value}
            type="button"
            onClick={() => setFilter(f.value)}
            className={cn("h-9 rounded-full border px-3 text-[13px] font-medium pointer-coarse:h-11", filter === f.value ? "border-ink bg-ink text-bg" : "border-line bg-surface text-ink-2 hover:bg-soft")}
          >
            {f.label}
          </button>
        ))}
      </div>
      {accords === null ? (
        <div className="mt-10 flex justify-center text-ink-3">
          <Loader2 className="size-5 animate-spin" />
        </div>
      ) : failed && !accords.length ? (
        <p className="mt-10 text-center text-[15px] text-ink-3">L’historique n’a pas pu être lu. Réessayez dans un instant.</p>
      ) : !groups.length ? (
        <div className="mt-10 flex flex-col items-center gap-3 text-center text-ink-3">
          <ShieldCheck className="size-8" strokeWidth={1.6} />
          <p className="text-[15px]">{accords.length ? "Aucun accord pour ce choix." : "Vos réponses aux demandes des Experts s’afficheront ici."}</p>
        </div>
      ) : (
        groups.map((g) => (
          <section key={g.day}>
            <h2 className="mb-2 mt-5 px-0.5 text-[12.5px] font-semibold text-ink-3">{g.day}</h2>
            <div className="overflow-hidden rounded-2xl border border-line bg-surface">
              {g.rows.map((a) => {
                const who = face({ agentId: agentId!, profile: a.profile });
                const live = inForce(accords, a);
                return (
                  <div key={`${a.at}-${a.label}`} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-4 py-3.5 last:border-b-0 sm:flex-nowrap" data-accord={a.choice}>
                    <ExpertAvatar expert={who} size="sm" />
                    <div className="min-w-0 flex-1 basis-[calc(100%-48px)] sm:basis-auto">
                      <p className="text-[14.5px] font-semibold leading-snug text-ink [overflow-wrap:anywhere]">{standingLabel(a.label)}</p>
                      <p className="mt-0.5 text-[12.5px] text-ink-3">
                        {expert ? "" : `${who.displayName} · `}
                        {accordByline(a, tz)}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 max-sm:ml-[46px] sm:w-[250px] sm:justify-end">
                      <span className={cn("inline-flex h-[26px] items-center whitespace-nowrap rounded-full px-2.5 text-[12px] font-semibold", BADGE[a.choice])}>{ACCORD_BADGE[a.choice]}</span>
                      {live && (
                        <button type="button" disabled={busy === a.at} onClick={() => void revoke(a)} className="whitespace-nowrap text-[13px] font-semibold text-brand hover:underline disabled:opacity-50 pointer-coarse:min-h-11">
                          Ne plus autoriser
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ))
      )}
    </div>
  );
}
