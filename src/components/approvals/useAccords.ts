"use client";

import { useCallback, useEffect, useState } from "react";
import { accordLabel, type Accord, type AccordChoice } from "@/lib/accords";

export const accordsPath = (agentId: string) => `/api/agents/${encodeURIComponent(agentId)}/accords`;

// Every page that shows the history reads it again after an answer kept here.
const EVENT = "yelema:accords";

/** Keeps an answer in the member's history; never in the way of the answer itself (a failure is only logged). */
export async function keepAccord(agentId: string, profile: string | null, message: string, choice: AccordChoice): Promise<boolean> {
  const label = accordLabel(message);
  if (!label) return false;
  const res = await fetch(accordsPath(agentId), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ profile, label, choice }),
  }).catch(() => null);
  if (!res?.ok) {
    console.error("[accords] not kept", res?.status ?? "network");
    return false;
  }
  window.dispatchEvent(new CustomEvent(EVENT, { detail: agentId }));
  return true;
}

/** One instance's history, read again whenever an answer is kept in this tab. `null` while it loads. */
export function useAccords(agentId: string | null): { accords: Accord[] | null; failed: boolean } {
  const [state, setState] = useState<{ accords: Accord[] | null; failed: boolean }>({ accords: null, failed: false });
  const load = useCallback(() => {
    if (!agentId) return;
    fetch(accordsPath(agentId), { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<{ accords?: Accord[] }>) : Promise.reject(r.status)))
      .then((d) => setState({ accords: d.accords ?? [], failed: false }))
      .catch(() => setState((s) => ({ accords: s.accords ?? [], failed: true })));
  }, [agentId]);
  useEffect(() => {
    load();
    const on = (e: Event) => (e as CustomEvent<string>).detail === agentId && load();
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, [load, agentId]);
  return state;
}
