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

// The badges follow Updates (Leslie, 14/12, option A): with Djénéba installed, a proposal not taken up yet counts on
// her row of the Experts menu and opens her Updates, from the menu as from the bell; an answer stays with its Expert.

export interface NoteRef {
  key: string;
  agentId: string;
  profile: string | null;
  kind: string;
  silent?: boolean;
}

/** A notification of a routine run that brought something up, not taken up yet: a card of Updates. */
export function isProposalNote(n: NoteRef, dug: readonly string[] | undefined): boolean {
  return n.kind === "routine" && !n.silent && !(dug ?? []).includes(n.key);
}

/** Where a notification counts and opens: Djénéba's Updates for a proposal when she is installed, else its own Expert. */
export function noteHome(n: NoteRef, host: UpdatesExpert | null, dug: readonly string[] | undefined): { agentId: string; profile: string | null; updates: boolean } {
  if (host && isProposalNote(n, dug)) return { agentId: host.agentId, profile: host.profileId, updates: true };
  return { agentId: n.agentId, profile: n.profile, updates: false };
}

/** A proposal's line in the bell when it opens Djénéba's Updates: who proposes, then its subject. */
export function teamProposalTitle(name: string, subject?: string | null): string {
  const t = subject?.trim();
  return t ? `${name} propose : ${t}` : `${name} vous propose`;
}

// « Creuser » follows what the card says (Leslie, 14/12): a card that names another Expert of the team, or one Djénéba
// brought up herself, is dug with Djénéba, who coordinates; any other stays with the Expert who proposes it.

export interface NamedExpert extends UpdatesExpert {
  displayName: string;
  /** Its name at the catalogue (« Djénéba », « Père Noël »), even once renamed. */
  defaultName?: string | null;
}

const foldName = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
// A hyphen joins a compound first name (« Adèle-Marie »): a person, never the Expert.
const wordsOf = (t: string) => ` ${foldName(t).replace(/[^\p{L}\p{N}-]+/gu, " ").trim()} `;
const first = (name: string | null | undefined) => (name ?? "").trim().split(/\s+/)[0] ?? "";

/**
 * The names an Expert goes by in a text: the catalogue's whole (« Père Noël », never « Père »), and the one shown, its
 * first word when the client typed another name.
 */
export function namesOf(e: NamedExpert): string[] {
  const own = wordsOf(e.defaultName ?? "").trim();
  const shown = wordsOf(e.displayName).trim();
  return [...new Set([own, shown === own ? own : first(shown)].filter((n) => n.length >= 2))];
}

/** Whether `text` names an Expert of the team other than the proposer, as a whole word, accents aside. */
export function namesAnotherExpert(text: string, proposer: UpdatesExpert, team: readonly NamedExpert[]): boolean {
  const hay = wordsOf(text);
  return team.some((e) => !same(e, proposer.agentId, proposer.profileId) && namesOf(e).some((n) => hay.includes(` ${n} `)));
}

/** Where « Creuser » goes: Djénéba's space when the card names another Expert or is hers, else the proposer's. */
export function digHome(text: string, proposer: UpdatesExpert, team: readonly NamedExpert[], host: UpdatesExpert | null): "host" | "proposer" {
  if (!host) return "proposer";
  if (same(host, proposer.agentId, proposer.profileId)) return "host";
  return namesAnotherExpert(text, proposer, team) ? "host" : "proposer";
}

/** The first message of the conversation opened with Djénéba: who proposed what, then the card's text. */
export function digMessage(proposerName: string, title: string, text: string, max = 1500): string {
  const head = `Creusons ce point de ${first(proposerName) || proposerName} : « ${title.trim()} »`;
  // Plain words: the app's cards, tags, code and bold marks out.
  const body = text
    .replace(/<(yelema-[\w-]+)[^>]*>[\s\S]*?<\/\1>/g, "\n")
    .replace(/```[\s\S]*?(```|$)/g, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/\*\*|__/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (!body) return head;
  return `${head}\n\n${body.length > max ? `${body.slice(0, max - 1).trimEnd()}…` : body}`;
}

/** A conversation started by « Creuser avec Djénéba », to file in her project once Hermes gives it its id. */
export interface DugChat {
  projectId: string;
  /** Her conversations before it: one the member opens meanwhile is never filed. */
  known: readonly string[];
}

/** The project `sessionId` goes in: the new conversation's, null for one that was already there. */
export function dugChatProject(pending: DugChat, sessionId: string): string | null {
  return pending.known.includes(sessionId) ? null : pending.projectId;
}
