// When each message of a conversation was written: its time under it, and a line for each new day
// (« Aujourd’hui », « Hier », « 12 déc. »), in the member's time zone. No imports: tested.

const DAY = 86_400_000;

const dayOf = (t: number, timeZone?: string) => new Date(t).toLocaleDateString("fr-FR", { year: "numeric", month: "2-digit", day: "2-digit", timeZone });

/** « 14 h 05 », as a French reader says it. */
export function messageTime(at: number, timeZone?: string): string {
  const [h, m] = new Date(at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone }).split(":");
  return `${Number(h)} h ${m}`;
}

/** The day line: « Aujourd’hui », « Hier », else « 12 déc. » (with the year when it is not this one). */
export function messageDay(at: number, now: number, timeZone?: string): string {
  if (dayOf(at, timeZone) === dayOf(now, timeZone)) return "Aujourd’hui";
  if (dayOf(at, timeZone) === dayOf(now - DAY, timeZone)) return "Hier";
  const year = (t: number) => new Date(t).toLocaleDateString("fr-FR", { year: "numeric", timeZone });
  return new Date(at).toLocaleDateString("fr-FR", { day: "numeric", month: "short", ...(year(at) === year(now) ? {} : { year: "numeric" }), timeZone });
}

/** For each message, the day line to draw above it, or null: only where the day changes from the previous dated one. */
export function dayLines(ats: readonly (number | null | undefined)[], now: number, timeZone?: string): (string | null)[] {
  let last: string | null = null;
  return ats.map((at) => {
    if (at == null) return null;
    const day = dayOf(at, timeZone);
    if (day === last) return null;
    last = day;
    return messageDay(at, now, timeZone);
  });
}
