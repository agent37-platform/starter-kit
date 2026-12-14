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

/** Every run of a schedule during the week that starts at `monday`, at most `limit` (an every-10-minutes one
 *  would fill the screen: it is one block per day, see `isFrequent`). */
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

/** More than 6 runs a day: shown as one band « toutes les N min » rather than a block per run. */
export function isFrequent(schedule: string): boolean {
  const f = schedule.trim().split(/\s+/);
  if (f.length !== 5) return false;
  const minutes = cronField(f[0], 0, 59);
  const hours = cronField(f[1], 0, 23);
  return !!minutes && !!hours && minutes.size * hours.size > 6;
}

export interface WeekItem<T> {
  item: T;
  day: number;
  /** Start and end, in minutes after midnight. */
  start: number;
  end: number;
  /** Side by side when two runs overlap: its lane and how many lanes the group has. */
  lane: number;
  lanes: number;
}

/** Each run placed: a block lasts until the next one of the day, between `min` and `max` minutes, and runs that
 *  still overlap sit side by side. */
export function layoutWeek<T>(runs: { item: T; day: number; minute: number }[], min = 30, max = 60): WeekItem<T>[] {
  const out: WeekItem<T>[] = [];
  for (let day = 0; day < 7; day++) {
    const today = runs.filter((r) => r.day === day).sort((a, b) => a.minute - b.minute);
    const starts = [...new Set(today.map((r) => r.minute))];
    const placed = today.map((r) => {
      const next = starts.find((m) => m > r.minute);
      const end = r.minute + Math.max(min, Math.min(max, next === undefined ? max : next - r.minute));
      return { item: r.item, day, start: r.minute, end, lane: 0, lanes: 1 };
    });
    // Groups of blocks that touch each other share their lanes.
    let group: typeof placed = [];
    let groupEnd = -1;
    const close = () => {
      const lanesEnd: number[] = [];
      for (const p of group) {
        let lane = lanesEnd.findIndex((e) => e <= p.start);
        if (lane < 0) lane = lanesEnd.length;
        lanesEnd[lane] = p.end;
        p.lane = lane;
      }
      for (const p of group) p.lanes = lanesEnd.length;
      out.push(...group);
      group = [];
    };
    for (const p of placed) {
      if (group.length && p.start >= groupEnd) close();
      group.push(p);
      groupEnd = Math.max(groupEnd, p.end);
    }
    close();
  }
  return out;
}

/** The hours the grid shows: 6 h to 20 h, widened to hold every run. */
export function hoursShown(items: readonly { start: number; end: number }[], from = 6, to = 20): [number, number] {
  let a = from;
  let b = to;
  for (const i of items) {
    a = Math.min(a, Math.floor(i.start / 60));
    b = Math.max(b, Math.ceil(i.end / 60));
  }
  return [a, Math.min(24, b)];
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
