"use client";

import { useEffect, useMemo, useState } from "react";
import { useExpertsContext } from "@/components/experts/ExpertsProvider";
import { sessionsStore } from "@/lib/sessions-client";
import { updatesMode, updatesSpaces, type SpaceSessions } from "@/lib/team-updates";
import type { Expert } from "@/lib/types";
import type { ChatSession } from "./types";

// The spaces Updates reads, with their conversations: Djénéba's view holds every Expert's (Leslie, 14/12), from the
// tab's sessions store (one grouped call per instance, already read for the bell's routine runs), the open space
// from the chat's own list. Any other Expert: none, unless Djénéba is not installed (its own, as before).
export function useTeamUpdates(agentId: string, profile: string | null, sessions: ChatSession[]) {
  const { experts } = useExpertsContext();
  // Until the team is known, the open Expert is its own team: its Updates as before.
  const team = useMemo<Expert[]>(() => {
    if (experts.some((e) => e.agentId === agentId && e.profileId === profile)) return experts;
    return profile ? [{ agentId, profileId: profile, displayName: "", agentName: null, gateway: null, distribution: null }, ...experts] : experts;
  }, [experts, agentId, profile]);
  const mode = updatesMode(team, agentId, profile);
  const others = useMemo(
    () => (mode.team ? updatesSpaces(team, agentId, profile).filter((e) => !(e.agentId === agentId && e.profileId === profile)) : []),
    [mode.team, team, agentId, profile]
  );
  const signature = others.map((e) => `${e.agentId}|${e.profileId}`).join(",");
  const [held, setHeld] = useState<Record<string, ChatSession[]>>({});

  useEffect(() => {
    if (!others.length) return;
    let live = true;
    const put = (e: Expert, list: ChatSession[]) => live && setHeld((h) => (h[`${e.agentId}|${e.profileId}`] === list ? h : { ...h, [`${e.agentId}|${e.profileId}`]: list }));
    for (const e of others) {
      const got = sessionsStore.get(e.agentId, e.profileId);
      if (got) put(e, got.sessions);
    }
    // A copy read in the last half minute answers at once; the store groups the rest in one call per instance.
    void Promise.all(others.map((e) => sessionsStore.read(e.agentId, e.profileId, 30_000).then((d) => put(e, d.sessions), () => undefined)));
    const offs = others.map((e) => sessionsStore.subscribe(e.agentId, e.profileId, (d) => put(e, d.sessions)));
    return () => {
      live = false;
      offs.forEach((off) => off());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  const spaces = useMemo<SpaceSessions<Expert, ChatSession>[]>(() => {
    if (!mode.show) return [];
    const own = team.find((e) => e.agentId === agentId && e.profileId === profile)!;
    return [{ expert: own, sessions }, ...others.map((e) => ({ expert: e, sessions: held[`${e.agentId}|${e.profileId}`] ?? [] }))];
  }, [mode.show, team, agentId, profile, sessions, others, held]);

  return { show: mode.show, team: mode.team, spaces };
}
