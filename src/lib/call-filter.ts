import type { CallRecord } from "./voice";

/** Under this, a call that left no trace is a failed connection or an instant hang-up. */
export const EMPTY_CALL_SECONDS = 15;

function seconds(c: CallRecord): number | null {
  if (typeof c.durationSeconds === "number") return c.durationSeconds;
  const a = Date.parse(c.startedAt), b = c.endedAt ? Date.parse(c.endedAt) : NaN;
  return Number.isFinite(a) && Number.isFinite(b) ? Math.max(0, (b - a) / 1000) : null;
}

/**
 * A call worth listing (Leslie, 30/11, 2A : « ne pas les afficher tout simplement ») : a call still open, or one that lasted
 * 15 s or more, or one that left a subject, a summary or a transcript. An 8-second call with nothing in it is left out
 * of the LISTS only (Appels, the Expert's panel): the route serves every call, so a call card or a link still finds it
 * (Sélim, #214).
 */
export function worthListing(c: CallRecord): boolean {
  if (c.status === "open") return true;
  if (c.subject?.trim() || c.summary?.some((l) => l.trim()) || c.transcript?.length) return true;
  if (c.keyPoints?.length || c.decisions?.length || c.nextSteps?.length) return true;
  const s = seconds(c);
  return s === null || s >= EMPTY_CALL_SECONDS;
}
