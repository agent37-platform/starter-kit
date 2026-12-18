"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { usePendingApprovals } from "@/components/activity/ActivityProvider";
import { useExpertsContext } from "@/components/experts/ExpertsProvider";
import { usePoll } from "@/components/usePoll";
import { INBOX_EVENT } from "@/components/a-traiter/reply";
import { apiFetch } from "@/lib/api";
import { mergeInbox, type Inbox, type InboxDecision, type InboxEtat, type InboxItem } from "@/lib/a-traiter";

// Read often enough for a question to be seen within the minute; the instance's events read it at once after a turn.
const POLL_MS = 60_000;

export interface ATraiter {
  inbox: Inbox;
  /** False until the first read is back. */
  loaded: boolean;
  /** An expert could not be read: what shows may be incomplete. */
  partial: boolean;
  close: (item: InboxItem, etat: InboxEtat, extra?: { decision?: InboxDecision; note?: string }) => Promise<boolean>;
  refresh: () => void;
}

const EMPTY: Inbox = { approvals: [], groups: [], count: 0 };
const Ctx = createContext<ATraiter>({ inbox: EMPTY, loaded: false, partial: false, close: async () => false, refresh: () => undefined });
export const useATraiter = () => useContext(Ctx);

const inboxPath = (agentId: string, itemId = "") => `/api/agents/${encodeURIComponent(agentId)}/a-traiter${itemId ? `/${encodeURIComponent(itemId)}` : ""}`;

/** The member's « À traiter » for the whole shell (menu badge, page): read on the instances, kept in this tab only. */
export function ATraiterProvider({ children }: { children: ReactNode }) {
  const { experts } = useExpertsContext();
  const approvals = usePendingApprovals();
  const [read, setRead] = useState<{ items: InboxItem[]; partial: boolean } | null>(null);
  // Closed in this tab before the next read says so.
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const byAgent = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const e of experts) if (e.profileId) m.set(e.agentId, [...(m.get(e.agentId) ?? []), e.profileId]);
    return m;
  }, [experts]);
  const key = [...byAgent].map(([a, ps]) => `${a}:${ps.join(",")}`).join(";");

  const load = useCallback(async () => {
    const all = await Promise.all(
      [...byAgent].map(([agentId, profiles]) =>
        apiFetch<{ items: InboxItem[]; partial: boolean }>(`${inboxPath(agentId)}?profiles=${encodeURIComponent(profiles.join(","))}`, { cache: "no-store" }).catch(() => null)
      )
    );
    const items = all.flatMap((r) => r?.items ?? []);
    setRead({ items, partial: all.some((r) => !r || r.partial) });
    // A close the instance has taken no longer comes back; one still on its way stays hidden.
    setClosed((s) => new Set([...s].filter((k) => items.some((i) => `${i.agentId}/${i.id}` === k))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const poller = usePoll(load, {
    everyMs: POLL_MS,
    enabled: byAgent.size > 0,
    live: true,
    minMs: POLL_MS,
    liveMs: POLL_MS,
    runOnShow: true,
    agentId: [...byAgent.keys()],
    wake: { types: ["turn.ended", "routine.ended"] },
  });

  const close = useCallback<ATraiter["close"]>(async (item, etat, extra) => {
    setClosed((s) => new Set(s).add(`${item.agentId}/${item.id}`));
    const ok = await apiFetch(inboxPath(item.agentId, item.id), { method: "POST", body: JSON.stringify({ profile: item.profile, etat, ...extra }) })
      .then(() => true)
      .catch(() => false);
    if (!ok) {
      setClosed((s) => {
        const next = new Set(s);
        next.delete(`${item.agentId}/${item.id}`);
        return next;
      });
      toast.error("Ce changement n’a pas été enregistré. Réessayez.");
    }
    return ok;
  }, []);

  const refresh = useCallback(() => poller.current?.kick(), [poller]);
  useEffect(() => {
    window.addEventListener(INBOX_EVENT, refresh);
    return () => window.removeEventListener(INBOX_EVENT, refresh);
  }, [refresh]);
  const inbox = useMemo(
    () => mergeInbox((read?.items ?? []).filter((i) => !closed.has(`${i.agentId}/${i.id}`)), approvals.items, Date.now()),
    [read, closed, approvals.items]
  );
  const value = useMemo<ATraiter>(
    () => ({ inbox, loaded: read !== null, partial: read?.partial ?? false, close, refresh }),
    [inbox, read, close, refresh]
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
