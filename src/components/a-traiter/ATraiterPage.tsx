"use client";

import { useEffect, useState } from "react";
import { Inbox, Loader2 } from "lucide-react";
import { useATraiter } from "@/components/a-traiter/ATraiterProvider";
import { InboxRow } from "@/components/a-traiter/InboxRow";
import { ApprovalRow } from "@/components/approvals/ApprovalRow";
import { KIND_LABEL } from "@/lib/a-traiter";

function Heading({ label, count }: { label: string; count: number }) {
  return (
    <h2 className="mb-2 mt-7 flex items-center gap-2 px-0.5 text-[13px] font-semibold text-ink-3">
      {label}
      <span className="grid h-5 min-w-5 place-items-center rounded-full bg-soft-2 px-1.5 text-[11.5px] text-ink-2">{count}</span>
    </h2>
  );
}

// « À traiter »: everything that needs the member, by kind; agreements are answered as in the bell.
export function ATraiterPage() {
  const { inbox, loaded, partial, refresh } = useATraiter();
  // Due dates and ages move on their own.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);
  // Opened: read again at once, whatever the poll's timer says.
  useEffect(() => refresh(), [refresh]);
  const validate = inbox.groups.find((g) => g.kind === "valider")?.items ?? [];
  const rest = inbox.groups.filter((g) => g.kind !== "valider");

  return (
    <div className="mx-auto w-full max-w-[820px] px-4 pt-6 pb-28 sm:px-8">
      <h1 className="font-display text-[28px] font-bold tracking-tight text-ink sm:text-[32px]">À traiter</h1>
      {partial && <p className="mt-2 text-[13px] text-ink-3">Une partie n’a pas pu être lue. Elle reviendra au prochain passage.</p>}
      {!loaded && !inbox.count ? (
        <div className="mt-12 flex justify-center text-ink-3">
          <Loader2 className="size-5 animate-spin" />
        </div>
      ) : !inbox.count ? (
        <div className="mt-12 flex flex-col items-center gap-3 text-center text-ink-3" data-inbox-empty>
          <Inbox className="size-8" strokeWidth={1.6} />
          <p className="text-[15px]">Rien à traiter pour l’instant.</p>
        </div>
      ) : (
        <>
          {inbox.approvals.length + validate.length > 0 && (
            <section>
              <Heading label={KIND_LABEL.valider} count={inbox.approvals.length + validate.length} />
              <div className="flex flex-col gap-3">
                {inbox.approvals.map((p) => (
                  <ApprovalRow key={p.requestId} p={p} large />
                ))}
                {validate.map((i) => (
                  <InboxRow key={`${i.agentId}/${i.id}`} item={i} now={now} />
                ))}
              </div>
            </section>
          )}
          {rest.map((g) => (
            <section key={g.kind}>
              <Heading label={KIND_LABEL[g.kind]} count={g.items.length} />
              <div className="flex flex-col gap-3">
                {g.items.map((i) => (
                  <InboxRow key={`${i.agentId}/${i.id}`} item={i} now={now} />
                ))}
              </div>
            </section>
          ))}
        </>
      )}
    </div>
  );
}
