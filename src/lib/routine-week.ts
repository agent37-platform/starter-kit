// The week view of the routines (Leslie, 13/12): when each one runs during a week, as a calendar shows it. Schedules
// are Hermes's five-field cron or an ISO one-off, read in the routines' time zone (UTC, Abidjan's all year).
// Pure: `node --test`.

const DAY_MS = 86_400_000;

/** Monday 00:00 UTC of the week holding `at`. */
export function weekStart(at: number): number {
  const d = new Date(at);
  const day = (d.getUTCDay() + 6) % 7; // Monday = 0
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - day * DAY_MS;
}

/** The values one cron field allows, or null when the field cannot be read. */
export function cronField(field: string, min: number, max: number): Set<number> | null {
  const out = new Set<number>();
  for (const part of field.split(",")) {
    const m = /^(\*|(\d{1,2})(?:-(\d{1,2}))?)(?:\/(\d{1,2}))?$/.exec(part.trim());
    if (!m) return null;
    const step = m[4] ? Number(m[4]) : 1;
    if (step < 1) return null;
    const from = m[1] === "*" ? min : Number(m[2]);
    const to = m[1] === "*" ? max : m[3] !== undefined ? Number(m[3]) : m[4] ? max : from;
    if (from < min || to > max || from > to) return null;
    for (let v = from; v <= to; v += step) out.add(v);
  }
  return out;
}

export interface Occurrence {
  /** 0 = Monday … 6 = Sunday. */
  day: number;
  /** Minutes after midnight. */
  minute: number;
}

/** Every run of a schedule during the week that starts at `monday`, at most `limit` (one that runs several
 *  times a day is a line of its own, see `isFrequent`). */
export function occurrences(schedule: string, monday: number, limit = 500): Occurrence[] {
  const s = schedule.trim();
  if (s.includes("T")) {
    const at = Date.parse(s);
    if (Number.isNaN(at) || at < monday || at >= monday + 7 * DAY_MS) return [];
    const d = new Date(at);
    return [{ day: Math.floor((at - monday) / DAY_MS), minute: d.getUTCHours() * 60 + d.getUTCMinutes() }];
  }
  const f = s.split(/\s+/);
  if (f.length !== 5) return [];
  const minutes = cronField(f[0], 0, 59);
  const hours = cronField(f[1], 0, 23);
  const doms = cronField(f[2], 1, 31);
  const months = cronField(f[3], 1, 12);
  // Days by name (« MON-FRI ») or number, Sunday as 0 or 7 (« 5-7 »).
  const NAMES: Record<string, string> = { SUN: "0", MON: "1", TUE: "2", WED: "3", THU: "4", FRI: "5", SAT: "6" };
  const dows7 = cronField(f[4].toUpperCase().replace(/[A-Z]{3}/g, (n) => NAMES[n] ?? n), 0, 7);
  const dowsRaw = dows7 && new Set([...dows7].map((d) => d % 7));
  if (!minutes || !hours || !doms || !months || !dowsRaw) return [];
  const anyDom = f[2] === "*";
  const anyDow = f[4] === "*";
  const out: Occurrence[] = [];
  for (let day = 0; day < 7; day++) {
    const d = new Date(monday + day * DAY_MS);
    if (!months.has(d.getUTCMonth() + 1)) continue;
    const domOk = doms.has(d.getUTCDate());
    const dowOk = dowsRaw.has(d.getUTCDay());
    // cron: when both are restricted, either one is enough.
    const runs = anyDom && anyDow ? true : anyDom ? dowOk : anyDow ? domOk : domOk || dowOk;
    if (!runs) continue;
    for (const h of [...hours].sort((a, b) => a - b))
      for (const m of [...minutes].sort((a, b) => a - b)) {
        out.push({ day, minute: h * 60 + m });
        if (out.length >= limit) return out;
      }
  }
  return out;
}

/** More than 2 runs a day: one line under « En continu » rather than a block per run. */
export function isFrequent(schedule: string): boolean {
  if (/^(?:every\s+)?\d{1,4}\s*(?:m|h)/i.test(schedule.trim())) return true; // « every 30m »
  const f = schedule.trim().split(/\s+/);
  if (f.length !== 5) return false;
  const minutes = cronField(f[0], 0, 59);
  const hours = cronField(f[1], 0, 23);
  return !!minutes && !!hours && minutes.size * hours.size > 2;
}

export type DayPart = "Matin" | "Après-midi" | "Soir";
export const dayPart = (minute: number): DayPart => (minute < 12 * 60 ? "Matin" : minute < 18 * 60 ? "Après-midi" : "Soir");

export interface WeekRow<T> {
  item: T;
  /** Minutes after midnight. */
  minute: number;
  /** The days it runs, as bars of days in a row: [0, 4] = Monday to Friday. */
  spans: [number, number][];
}

/** One row per routine and hour, earliest first, its consecutive days joined in one bar. */
export function weekRows<T>(runs: readonly { item: T; day: number; minute: number }[]): WeekRow<T>[] {
  const rows = new Map<T, Map<number, Set<number>>>();
  for (const r of runs) {
    const hours = rows.get(r.item) ?? new Map<number, Set<number>>();
    rows.set(r.item, hours.set(r.minute, (hours.get(r.minute) ?? new Set<number>()).add(r.day)));
  }
  const out: WeekRow<T>[] = [];
  for (const [item, hours] of rows)
    for (const [minute, days] of hours) {
      const spans: [number, number][] = [];
      for (const d of [...days].sort((a, b) => a - b)) {
        const last = spans[spans.length - 1];
        if (last && last[1] === d - 1) last[1] = d;
        else spans.push([d, d]);
      }
      out.push({ item, minute, spans });
    }
  return out.sort((a, b) => a.minute - b.minute || a.spans[0][0] - b.spans[0][0]);
}

/** The next time a schedule runs after `now`, within about two months; null when it cannot be told. */
export function nextRun(schedule: string, now: number): number | null {
  if (schedule.includes("T")) {
    const at = Date.parse(schedule);
    return at > now ? at : null;
  }
  for (let monday = weekStart(now), i = 0; i < 9; i++, monday += 7 * DAY_MS)
    for (const o of occurrences(schedule, monday, 10_080)) {
      const at = monday + o.day * DAY_MS + o.minute * 60_000;
      if (at > now) return at;
    }
  return null;
}

/** « 14 au 20 déc. 2026 », « 28 déc. 2026 au 3 janv. 2027 ». */
export function weekLabel(monday: number): string {
  const sunday = monday + 6 * DAY_MS;
  const fmt = (t: number, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", ...o }).format(t);
  const a = new Date(monday);
  const b = new Date(sunday);
  if (a.getUTCFullYear() !== b.getUTCFullYear()) return `${fmt(monday, { day: "numeric", month: "short", year: "numeric" })} au ${fmt(sunday, { day: "numeric", month: "short", year: "numeric" })}`;
  if (a.getUTCMonth() !== b.getUTCMonth()) return `${fmt(monday, { day: "numeric", month: "short" })} au ${fmt(sunday, { day: "numeric", month: "short", year: "numeric" })}`;
  return `${a.getUTCDate()} au ${fmt(sunday, { day: "numeric", month: "short", year: "numeric" })}`;
}
