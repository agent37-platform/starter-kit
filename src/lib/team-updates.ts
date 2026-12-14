import { convKey } from "./activity.ts";
import type { ChatMarks } from "./chat-marks.ts";
import { isProposal, type ProposalRow } from "./proposals.ts";
import { inUpdates } from "./updates.ts";

// « Updates » lives in Djénéba's space only (Leslie, 14/12, option A): what every Expert of the team brings up on its
// own gathers there, newest first, each card naming who proposes it. The other Experts have no Updates row; their
// proposals stay out of their « Tout » until taken up, as before. Without Djénéba installed, each Expert keeps its own
// Updates, so nothing is lost. No `@/` imports: tested.

export interface UpdatesExpert {
  agentId: string;
  profileId: string;
  catalogueKey?: string | null;
}

/** Djénéba, by her catalogue key (else her profile): the client may have renamed her, never her key. */
export const isUpdatesHost = (e: { catalogueKey?: string | null; profileId: string }) => (e.catalogueKey ?? e.profileId).toLowerCase().includes("djeneba");

/** The Expert whose space holds everyone's Updates, null when Djénéba is not installed. */
export function updatesHost<E extends UpdatesExpert>(experts: readonly E[]): E | null {
  return experts.find(isUpdatesHost) ?? null;
}

const same = (a: UpdatesExpert, agentId: string, profile: string | null) => a.agentId === agentId && a.profileId === (profile ?? "");

/**
 * Who shows an Updates row and view: Djénéba alone when she is installed (for the whole team), else every Expert for
 * itself. `team` true: the view gathers every Expert's proposals.
 */
export function updatesMode(experts: readonly UpdatesExpert[], agentId: string, profile: string | null): { show: boolean; team: boolean } {
  if (!profile) return { show: false, team: false };
  const host = updatesHost(experts);
  if (!host) return { show: true, team: false };
  return same(host, agentId, profile) ? { show: true, team: true } : { show: false, team: false };
}

/** The spaces Updates reads: the whole team for Djénéba, the Expert alone otherwise. */
export function updatesSpaces<E extends UpdatesExpert>(experts: readonly E[], agentId: string, profile: string | null): E[] {
  const mode = updatesMode(experts, agentId, profile);
  if (!mode.show) return [];
  return mode.team ? [...experts] : experts.filter((e) => same(e, agentId, profile));
}

export interface SpaceSessions<E, S> {
  expert: E;
  sessions: readonly S[];
}

type Row = ProposalRow & { session_id: string; last_active: number };

export interface TeamProposal<E, S> {
  expert: E;
  session: S;
  /** convKey in the proposing Expert's space: what dig, later and unread read. */
  key: string;
}

const ms = (t: number) => (t < 1e12 ? t * 1000 : t);

/** Every proposal of these spaces, archived ones out, newest first; `fresh` keeps only those not taken up yet. */
export function teamProposals<E extends UpdatesExpert, S extends Row>(spaces: readonly SpaceSessions<E, S>[], marks: ChatMarks, { fresh = false } = {}): TeamProposal<E, S>[] {
  const archived = new Set(marks.archived);
  const out: TeamProposal<E, S>[] = [];
  const seen = new Set<string>();
  for (const { expert, sessions } of spaces) {
    for (const s of sessions) {
      const key = convKey(expert.agentId, expert.profileId, s.session_id);
      if (seen.has(key) || archived.has(key) || !isProposal(s)) continue;
      if (fresh && !inUpdates(s, key, marks)) continue;
      seen.add(key);
      out.push({ expert, session: s, key });
    }
  }
  return out.sort((a, b) => ms(b.session.last_active) - ms(a.session.last_active));
}

/** The count on the Updates row: proposals not taken up, unread and not put aside, across the spaces. */
export function unreadUpdates<E extends UpdatesExpert, S extends Row>(spaces: readonly SpaceSessions<E, S>[], marks: ChatMarks, isUnread: (key: string) => boolean): number {
  const later = new Set(marks.later ?? []);
  return teamProposals(spaces, marks, { fresh: true }).filter((p) => isUnread(p.key) && !later.has(p.key)).length;
}
