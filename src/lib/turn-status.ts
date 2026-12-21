// What the runtime says of a turn that waits (contract of 09/11, `response.status` on /v1/responses): the model
// quota is spent (`rate_limit`), the servers are overloaded and it tries again (`retry`), or nothing has come
// for a minute (`waiting`). Its `message` is a French sentence ready to show; it stands under the expert's
// bubble until the next state replaces it, and goes at the first text, the first tool, or the end of the turn.

export type TurnStatusKind = "rate_limit" | "retry" | "waiting";

export interface TurnStatus {
  kind: TurnStatusKind;
  message: string;
  /** When the quota frees up (ISO 8601), when known: the message already says it. */
  resetsAt: string | null;
}

const KINDS: readonly string[] = ["rate_limit", "retry", "waiting"];

/** The state a `response.status` event carries; null when it is not one this app knows how to say. */
export function parseTurnStatus(data: unknown): TurnStatus | null {
  if (!data || typeof data !== "object") return null;
  const { kind, message, resets_at } = data as { kind?: unknown; message?: unknown; resets_at?: unknown };
  if (typeof kind !== "string" || !KINDS.includes(kind)) return null;
  if (typeof message !== "string" || !message.trim()) return null;
  const resetsAt = typeof resets_at === "string" && resets_at ? resets_at : null;
  const said = kind === "rate_limit" && resetsAt ? quotaSentence(resetsAt) : null;
  return { kind: kind as TurnStatusKind, message: said ?? message.trim(), resetsAt };
}

const DAYS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

/** « heure d'Abidjan », « heure de Paris »: the city of the device's time zone; « heure de votre appareil » without one. */
export function zoneLabel(tz: string | undefined): string {
  const city = tz && tz.includes("/") ? tz.split("/").pop()!.replace(/_/g, " ") : "";
  if (!city || /^(UTC|GMT|Etc)/i.test(tz ?? "")) return "heure de votre appareil";
  return /^[aeiouyéèêàâîôûh]/i.test(city) ? `heure d’${city}` : `heure de ${city}`;
}

/**
 * When the model's quota frees up, said with its day and its zone (Leslie, 05/12: « on comprend pas le créneau, si
 * c'est GMT, quel jour ? »): « aujourd'hui à 10 h 59 (heure d'Abidjan), dans 2 h 10 ». Null past or unreadable.
 */
export function quotaSentence(resetsAt: string, now = Date.now(), tz?: string): string | null {
  const at = Date.parse(resetsAt);
  if (!Number.isFinite(at) || at <= now) return null;
  const zone = tz ?? (typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : undefined);
  const parts = (t: number) => {
    const f = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short" });
    const o = Object.fromEntries(f.formatToParts(new Date(t)).map((p) => [p.type, p.value]));
    return { y: +o.year, m: +o.month, d: +o.day, h: +o.hour, min: o.minute, wd: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(o.weekday) };
  };
  const a = parts(at);
  const n = parts(now);
  const days = Math.round((Date.UTC(a.y, a.m - 1, a.d) - Date.UTC(n.y, n.m - 1, n.d)) / 86_400_000);
  const day = days <= 0 ? "aujourd’hui" : days === 1 ? "demain" : `${DAYS[a.wd]} ${a.d === 1 ? "1er" : a.d} ${MONTHS[a.m - 1]}`;
  const left = Math.round((at - now) / 60_000);
  const inH = Math.floor(left / 60);
  const inM = left % 60;
  const wait = left < 60 ? `dans ${Math.max(1, left)} min` : inM ? `dans ${inH} h ${String(inM).padStart(2, "0")}` : `dans ${inH} h`;
  return `⏱️ Votre modèle d’IA a atteint sa limite d’utilisation pour le moment. Il sera de nouveau disponible ${day} à ${a.h} h ${a.min} (${zoneLabel(zone)}), ${wait}. Je reprends dès que possible.`;
}

/**
 * The generic sentence for a failed turn, unless the last state said the quota was spent: the member then
 * reads why (and until when), not « réessayez dans un instant ».
 */
export function failureFallback(last: TurnStatus | null | undefined, generic: string): string {
  return last?.kind === "rate_limit" ? last.message : generic;
}
