// A salon call as the salon's screen reads it: the routes' answers, the announcement posted in the salon, and
// which message of the thread holds the call under way. Pure: tested.
import type { CallBotState } from "./bots.ts";
import { CALL_MAX_MINUTES, CALL_MINUTES } from "./meeting.ts";

/** How long a call is followed after its launch. */
export const CALL_HOURS = 12;

export interface CallCalendar {
  toolkit: "googlecalendar" | "outlook";
  account: string;
  label: string;
  email: string | null;
  /** A Google Meet or Microsoft Teams account of the member can open its meetings to the Experts' bots. */
  opens: boolean;
}

export interface CallView {
  link: string;
  /** Launch, in ms. */
  at: number;
  bots: { id: string; name: string; owner: string | null; state: CallBotState }[];
  /** Experts whose bot could not be created. */
  failed: string[];
  /** Over: see `callOver`. */
  over: boolean;
  /** The launcher's notetaker; null when the launcher has none (the call has no minutes). */
  notes: CallNotes | null;
}

/**
 * The launcher's notetaker: it takes the notes and writes the minutes through its own service. It is sent once an
 * Expert is in the meeting (`waiting` until then), and never if none comes in.
 */
export interface CallNotes {
  name: string;
  state: "waiting" | "joined" | "failed";
  /** Why it could not join, as its service says it; null otherwise. */
  problem: string | null;
}

/** The launch's answer. */
export interface LaunchView extends CallView {
  /** The meeting lets guests in without admission (`openMeeting`); false: the Experts wait to be admitted. */
  opened: boolean;
}

const names = (list: string[]): string => (list.length <= 1 ? (list[0] ?? "") : `${list.slice(0, -1).join(", ")} et ${list[list.length - 1]}`);

/** The message posted in the salon when a call starts. */
export function callAnnouncement(view: Pick<CallView, "link" | "bots" | "failed"> & { notes?: CallNotes | null }): string {
  const lines = [`Appel en cours : ${view.link}`];
  if (view.bots.length) lines.push(`${view.bots.length > 1 ? "Experts appelés" : "Expert appelé"} : ${names(view.bots.map((b) => b.name))}.`);
  if (view.failed.length) lines.push(`${names(view.failed)} n’${view.failed.length > 1 ? "ont" : "a"} pas pu rejoindre l’appel.`);
  if (view.notes?.state === "failed") lines.push(`${view.notes.name} n’a pas pu rejoindre l’appel : pas de compte rendu.`);
  else if (view.notes) lines.push(`${view.notes.name} prendra les notes et fera le compte rendu.`);
  return lines.join("\n");
}

/** Calls shown above a salon at most. */
export const MAX_SHOWN_CALLS = 3;

/**
 * The tickets of the calls announced in `thread` within `CALL_HOURS` by a member (`byMember`: a person of the
 * directory), newest first, `MAX_SHOWN_CALLS` at most. Each is checked by the server when its banner reads it.
 */
export function recentCalls(thread: readonly { at: number; author: string; call?: string }[] | null, nowSeconds: number, byMember: (author: string) => boolean): string[] {
  const tickets: string[] = [];
  for (const m of [...(thread ?? [])].sort((a, b) => b.at - a.at)) {
    if (tickets.length >= MAX_SHOWN_CALLS || nowSeconds - m.at > CALL_HOURS * 3600) break;
    if (m.call && byMember(m.author) && !tickets.includes(m.call)) tickets.push(m.call);
  }
  return tickets;
}

/** The bots not known to be out of the meeting. */
export function botsStillIn<B extends { id: string }>(bots: readonly B[], states: ReadonlyMap<string, CallBotState>): B[] {
  return bots.filter((b) => states.get(b.id) !== "gone");
}

/** Past `CALL_MAX_MINUTES` after its launch, a call's Experts are taken out. */
export const pastCeiling = (at: number, nowMs: number): boolean => nowMs - at >= CALL_MAX_MINUTES * 60_000;

/** A call is over when every Expert it brought is out of the meeting; with no Expert in it, once its planned hour has passed. */
export function callOver(bots: readonly { state: CallBotState }[], at: number, nowMs: number): boolean {
  return bots.length > 0 ? bots.every((b) => b.state === "gone") : nowMs - at >= CALL_MINUTES * 60_000;
}
