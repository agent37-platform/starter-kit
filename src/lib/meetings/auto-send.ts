import type { MeetingRecord } from "./record.ts";
import type { SendRule } from "./send-rule.ts";

/** The sentence of a send cut short: part of it may have left, so it is never sent again by itself. */
export const INTERRUPTED = "L’envoi a été interrompu. Vérifiez la boîte d’envoi avant de renvoyer.";

// Only what ended after the rule was saved goes out by itself: turning it on never mails last month's meetings.
// A failed automatic send is tried again 15 minutes later, 3 times in all (Sélim, revue #233); never an interrupted
// one (part of it may have left) nor a meeting that already sent to someone.
export const RETRY_AFTER_MS = 15 * 60_000;
export const MAX_TRIES = 3;

export function sendsByItself(record: MeetingRecord, rule: SendRule, now = Date.now()): boolean {
  if (record.pending || record.deliveries.length || !rule.updatedAt) return false;
  const f = record.lastFailure;
  if (f && (f.reason === INTERRUPTED || (f.tries ?? 1) >= MAX_TRIES || now - Date.parse(f.at) < RETRY_AFTER_MS)) return false;
  const ended = Date.parse(record.endedAt ?? record.createdAt);
  return Number.isFinite(ended) && ended > Date.parse(rule.updatedAt);
}

