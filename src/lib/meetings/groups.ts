// The meetings page in three blocks (Leslie, 01/12: « tout est mélangé, ce n'est pas facile à suivre ») :
// what still needs the person, the minutes already sent, and the meetings that produced none.
import { capitalized, counted } from "./labels.ts";
import type { MeetingStatus, MeetingView } from "./view.ts";

export type MeetingGroup = "todo" | "sent" | "none";
export type Tone = "warn" | "ready" | "ok" | "live" | "muted";

const NONE: ReadonlySet<MeetingStatus> = new Set<MeetingStatus>(["not_admitted", "failed", "empty"]);

export function groupOf(status: MeetingStatus): MeetingGroup | null {
  if (status === "scheduled") return null;
  if (status === "sent") return "sent";
  if (NONE.has(status)) return "none";
  return "todo";
}

export function groupMeetings(items: readonly MeetingView[]): Record<MeetingGroup, MeetingView[]> {
  const out: Record<MeetingGroup, MeetingView[]> = { todo: [], sent: [], none: [] };
  for (const m of items) {
    const g = groupOf(m.status);
    if (g) out[g].push(m);
  }
  const newest = (a: MeetingView, b: MeetingView) => Date.parse(meetingStart(b)) - Date.parse(meetingStart(a));
  for (const list of Object.values(out)) list.sort(newest);
  // An empty meeting (cancelled, nobody spoke) says less than a refused access: it goes last.
  out.none.sort((a, b) => Number(a.status === "empty") - Number(b.status === "empty"));
  return out;
}

const dayKey = (at: Date, timeZone?: string) => at.toLocaleDateString("fr-CA", { timeZone });
const hhmm = (at: Date, timeZone?: string) => at.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone });
const shortDay = (at: Date, timeZone?: string) => at.toLocaleDateString("fr-FR", { day: "numeric", month: "short", timeZone });

/** Left column: the time in bold for this week, the date in bold beyond. */
export function whenOf(iso: string, now: Date, timeZone?: string): { main: string; sub: string } {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return { main: "", sub: "" };
  const key = dayKey(at, timeZone);
  if (key === dayKey(now, timeZone)) return { main: hhmm(at, timeZone), sub: "Aujourd’hui" };
  if (key === dayKey(new Date(now.getTime() - 86_400_000), timeZone)) return { main: hhmm(at, timeZone), sub: "Hier" };
  if (Math.abs(now.getTime() - at.getTime()) < 6 * 86_400_000)
    return { main: hhmm(at, timeZone), sub: capitalized(at.toLocaleDateString("fr-FR", { weekday: "long", timeZone })) };
  return { main: shortDay(at, timeZone), sub: hhmm(at, timeZone) };
}

export const meetingStart = (m: MeetingView): string => m.joinedAt ?? m.event?.start ?? m.createdAt;

/** One line under the title: where the minutes stand, in plain words. */
export function statusLine(m: MeetingView, now: Date, timeZone?: string): { text: string; tone: Tone } {
  const tasks = m.minutes ? counted(m.minutes.tasks.length, "tâche", "tâches") : null;
  const expert = m.byline?.expert ?? "L’Expert";
  switch (m.status) {
    case "joining":
      return { text: `${expert} rejoint la réunion`, tone: "live" };
    case "waiting":
      return { text: `En salle d’attente : acceptez ${expert} dans la réunion`, tone: "live" };
    case "in_meeting":
      return { text: `${expert} est dans la réunion`, tone: "live" };
    case "processing":
    case "writing":
      return { text: "Compte rendu en cours de rédaction", tone: "live" };
    case "stalled":
      return { text: "Compte rendu pas encore rédigé", tone: "warn" };
    case "to_send":
      return { text: ["Compte rendu prêt", tasks].filter(Boolean).join(" · "), tone: "ready" };
    case "sending":
      return { text: "Envoi en cours", tone: "live" };
    case "sent": {
      const last = m.deliveries.at(-1);
      if (!last) return { text: ["Compte rendu envoyé", tasks].filter(Boolean).join(" · "), tone: "ok" };
      const at = new Date(last.at);
      const when = dayKey(at, timeZone) === dayKey(now, timeZone) ? `aujourd’hui à ${hhmm(at, timeZone)}` : `le ${shortDay(at, timeZone)} à ${hhmm(at, timeZone)}`;
      return { text: [`Envoyé à ${counted(last.to.length, "personne", "personnes")} ${when}`, tasks].filter(Boolean).join(" · "), tone: "ok" };
    }
    case "not_admitted":
      // Djénéba is the only note-taker (`isNotetaker`).
      return { text: `${expert} n’a pas été admise dans la réunion`, tone: "muted" };
    case "failed":
      return { text: m.lastFailure?.reason ?? "La réunion n’a pas pu être suivie", tone: "muted" };
    case "empty":
      return { text: "Personne n’a parlé, ou la réunion a été annulée", tone: "muted" };
    default:
      return { text: "", tone: "muted" };
  }
}

