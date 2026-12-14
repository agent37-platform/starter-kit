// The Experts a salon call brings into the meeting: those of the directory whose keys are in the salon, and the
// launcher's notetaker, who takes the notes and writes the minutes. Pure: tested.
import { expertParts, myMember, type BuzzEntry } from "../buzz.ts";

/** MeetStream creates 5 bots a minute at most on a prepaid account. */
export const MAX_CALL_EXPERTS = 5;

export interface CallExpert {
  /** Hermes profile, from the directory. */
  profil: string;
  /** The Expert's name, as its owner set it. */
  name: string;
  /** The owner's name, from the directory. */
  owner: string | null;
  /** The owner's member id. */
  membre: string;
}

/** The launcher's notetaker in the directory: its profile and name there, and the launcher's member id. */
export interface CallNotetaker {
  profil: string;
  name: string;
  membre: string;
}

/**
 * The Experts in a salon of `members` (relay keys), each once, by name; `over` counts those past `max`.
 * Only directory Experts count: a key that is no Expert's, or an Expert without a profile, brings no one.
 */
export function callExperts(directory: readonly BuzzEntry[], members: readonly string[], max = MAX_CALL_EXPERTS): { kept: CallExpert[]; over: number } {
  const inSalon = new Set(members);
  const seen = new Set<string>();
  const all: CallExpert[] = [];
  for (const e of directory) {
    if (e.type !== "expert" || !e.profil || !e.cles.some((k) => inSalon.has(k))) continue;
    const id = `${e.membre}\n${e.profil}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const { name, owner } = expertParts(e.nom);
    if (name.trim()) all.push({ profil: e.profil, name: name.trim(), owner, membre: e.membre });
  }
  all.sort((a, b) => a.name.localeCompare(b.name, "fr") || (a.owner ?? "").localeCompare(b.owner ?? "", "fr"));
  return { kept: all.slice(0, max), over: Math.max(0, all.length - max) };
}

/** The launcher's notetaker: their own Expert (`mine`: their relay keys) that `isNotetaker` recognises, in or out of the salon. */
export function launcherNotetaker(directory: readonly BuzzEntry[], mine: readonly string[], isNotetaker: (profil: string, nom: string) => boolean): CallNotetaker | null {
  const me = myMember([...directory], [...mine]);
  if (!me) return null;
  const entry = directory.find((e) => e.type === "expert" && e.membre === me && e.profil && isNotetaker(e.profil, e.nom));
  const name = entry ? expertParts(entry.nom).name.trim() : "";
  return entry?.profil && name ? { profil: entry.profil, name, membre: me } : null;
}

/** The salon Expert who is the launcher's notetaker, if it is in the salon: it then speaks and takes the minutes in one bot. */
export const notetakerIn = (kept: readonly CallExpert[], notetaker: CallNotetaker | null): CallExpert | null =>
  (notetaker && kept.find((e) => e.membre === notetaker.membre && e.profil === notetaker.profil)) || null;

const KEY = /^[0-9a-f]{64}$/;

/** The relay keys a browser sent: hex keys, each once, 200 at most; null for anything else. */
export function parseSalonKeys(raw: unknown): string[] | null {
  if (!Array.isArray(raw) || raw.length > 200 || !raw.every((k) => typeof k === "string" && KEY.test(k))) return null;
  return [...new Set(raw as string[])];
}
