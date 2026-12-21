// What the member answered to their experts' approval cards, kept on their own instance (`~/Livrables/.accords.json`)
// so « Accords › Historique » can list it after the conversation is gone (Leslie, 10/12: « le client pourra-t-il
// tracker l'historique de ses accords par agent ? »). One file per instance, newest first, every expert in it.
// No imports, so `node --test` runs it as is.

export type AccordChoice = "once" | "always" | "deny" | "revoked";

export interface Accord {
  /** ISO time of the answer. */
  at: string;
  /** The expert's Hermes profile (`client__expert`). */
  profile: string;
  choice: AccordChoice;
  /** The first line of the card: the same key `standingApprovals` gives a « Toujours ». */
  label: string;
  /** Who answered: name, else e-mail. */
  by: string | null;
}

export const ACCORDS_FILE = ".accords.json";
export const ACCORDS_MAX = 500;
export const ACCORDS_MAX_BYTES = 400_000;
const LABEL_MAX = 500;
const PROFILE = /^[A-Za-z0-9_-]{1,80}$/;
const CHOICES: readonly AccordChoice[] = ["once", "always", "deny", "revoked"];

export const isAccordChoice = (v: unknown): v is AccordChoice => typeof v === "string" && (CHOICES as readonly string[]).includes(v);
export const isAccordProfile = (v: unknown): v is string => typeof v === "string" && PROFILE.test(v);

/** The key of an approval: the first line of the card's text, trimmed; null when nothing is left. */
export function accordLabel(message: unknown): string | null {
  if (typeof message !== "string") return null;
  const line = message.trim().split("\n")[0].trim();
  return line ? line.slice(0, LABEL_MAX) : null;
}

function accordOf(v: unknown): Accord | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const label = accordLabel(o.label);
  if (typeof o.at !== "string" || !Number.isFinite(Date.parse(o.at)) || !isAccordProfile(o.profile) || !isAccordChoice(o.choice) || !label) return null;
  return { at: o.at, profile: o.profile, choice: o.choice, label, by: typeof o.by === "string" && o.by.trim() ? o.by.trim().slice(0, 120) : null };
}

/** The file's entries; an unreadable or absent file is an empty history (the next answer starts it again). */
export function parseAccords(text: string | null): Accord[] {
  if (!text) return [];
  try {
    const data = JSON.parse(text) as { accords?: unknown };
    return Array.isArray(data?.accords) ? data.accords.map(accordOf).filter((a): a is Accord => a !== null) : [];
  } catch {
    return [];
  }
}

export const serializeAccords = (list: readonly Accord[]): string => `${JSON.stringify({ accords: list }, null, 1)}\n`;

/** One more answer, newest first, the oldest dropped past `ACCORDS_MAX`. */
export function addAccord(list: readonly Accord[], a: Accord): Accord[] {
  return [a, ...list].slice(0, ACCORDS_MAX);
}

const keyOf = (a: Pick<Accord, "profile" | "label">) => `${a.profile}\n${a.label}`;

/** The « Toujours » still standing: the latest answer for that expert and that action is `always`. */
export function standingAccords(list: readonly Accord[]): Accord[] {
  const seen = new Set<string>();
  const out: Accord[] = [];
  for (const a of list) {
    const k = keyOf(a);
    if (seen.has(k)) continue;
    seen.add(k);
    if (a.choice === "always") out.push(a);
  }
  return out;
}

/** The actions of this expert whose « Toujours » was taken back since: the bar above the chat no longer shows them. */
export function revokedLabels(list: readonly Accord[], profile: string | null): Set<string> {
  const seen = new Set<string>();
  const out = new Set<string>();
  for (const a of list) {
    if (profile && a.profile !== profile) continue;
    const k = keyOf(a);
    if (seen.has(k)) continue;
    seen.add(k);
    if (a.choice === "revoked") out.add(a.label);
  }
  return out;
}

/** Whether this entry is the one in force for its action (a « Toujours » not taken back since). */
/** A withdrawal reads « retirée » only once the history kept it; a lost write is said, and changes nothing. */
export async function afterKept(kept: Promise<boolean>, revoked: () => void, failed: () => void): Promise<void> {
  if (await kept) revoked();
  else failed();
}

export function inForce(list: readonly Accord[], a: Accord): boolean {
  return a.choice === "always" && list.find((x) => keyOf(x) === keyOf(a)) === a;
}

export type AccordFilter = "all" | "always" | "once" | "deny" | "revoked";

export function filterAccords(list: readonly Accord[], profile: string | null, filter: AccordFilter): Accord[] {
  return list.filter((a) => (!profile || a.profile === profile) && (filter === "all" || a.choice === filter));
}

const DAY = 86_400_000;

/** « Aujourd'hui », « Hier », else the day: the list's group headings, in the member's time zone. */
export function dayHeading(at: string, now: number, timeZone?: string): string {
  const fmt = (t: number) => new Date(t).toLocaleDateString("fr-FR", { year: "numeric", month: "2-digit", day: "2-digit", timeZone });
  const t = Date.parse(at);
  if (fmt(t) === fmt(now)) return "Aujourd’hui";
  if (fmt(t) === fmt(now - DAY)) return "Hier";
  const sameYear = new Date(t).getFullYear() === new Date(now).getFullYear();
  return new Date(t).toLocaleDateString("fr-FR", { day: "numeric", month: "long", ...(sameYear ? {} : { year: "numeric" }), timeZone });
}

/** « Autorisé par Aïcha Koné à 09:41 » under an entry. */
export function accordByline(a: Accord, timeZone?: string): string {
  const verb = a.choice === "deny" ? "Refusé" : a.choice === "revoked" ? "Retiré" : "Autorisé";
  const hour = new Date(a.at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone });
  return `${verb}${a.by ? ` par ${a.by}` : ""} à ${hour}`;
}

export const ACCORD_BADGE: Record<AccordChoice, string> = { always: "Toujours", once: "Une fois", deny: "Refusé", revoked: "Retiré" };
