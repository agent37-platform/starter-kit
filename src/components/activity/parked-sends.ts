import { apiFetch } from "@/lib/api";
import { pendingSendsPath } from "@/lib/api-paths";
import type { PendingApproval } from "@/lib/pending-approvals";
import { freshParked, heldApprovals, type PendingSend } from "@/lib/pending-sends";
import { profileQuery } from "@/lib/profile-id";

// How far back a send a routine set aside is still news when its run is heard (the app may have been closed).
const NEWS_MS = 12 * 3_600_000;

/**
 * After a routine's run: the expert's parked sends for the bell, and those the run set aside that were never
 * announced (each marked in `announced`). `null` when the list cannot be read or the instance lacks it.
 */
export async function parkedAfterRun(agentId: string, profile: string | null, announced: Set<string>): Promise<{ held: PendingApproval[]; fresh: PendingApproval[] } | null> {
  const res = await apiFetch<{ sends: PendingSend[] | null }>(pendingSendsPath(agentId, profileQuery(profile))).catch(() => null);
  if (!res?.sends) return null;
  const now = Date.now();
  const held = heldApprovals(res.sends, agentId, profile, now);
  const fresh = new Set(freshParked(res.sends, now - NEWS_MS, announced, now).map((s) => s.id));
  fresh.forEach((id) => announced.add(id));
  return { held, fresh: held.filter((p) => fresh.has(p.sendId ?? "")) };
}
