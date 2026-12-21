import assert from "node:assert/strict";
import { test } from "node:test";
import { INTERRUPTED, MAX_TRIES, RETRY_AFTER_MS, sendsByItself } from "./auto-send.ts";
import type { MeetingRecord } from "./record.ts";
import type { SendRule } from "./send-rule.ts";

const NOW = Date.parse("2026-12-06T10:00:00Z");
const rule = { auto: true, updatedAt: "2026-12-01T08:00:00Z", updatedBy: "aicha@unifood.ci" } as SendRule;
const meeting = (over: Partial<MeetingRecord> = {}) =>
  ({ pending: null, deliveries: [], lastFailure: null, endedAt: "2026-12-06T09:00:00Z", createdAt: "2026-12-06T08:00:00Z", ...over }) as unknown as MeetingRecord;

test("un échec d'envoi automatique est retenté après 15 min, 3 fois en tout (revue de Sélim, #233)", () => {
  assert.equal(sendsByItself(meeting(), rule, NOW), true);
  const failedAt = (ms: number, tries?: number, reason = "Boîte injoignable") => meeting({ lastFailure: { at: new Date(NOW - ms).toISOString(), reason, ...(tries ? { tries } : {}) } });
  assert.equal(sendsByItself(failedAt(5 * 60_000), rule, NOW), false, "trop tôt");
  assert.equal(sendsByItself(failedAt(RETRY_AFTER_MS + 1), rule, NOW), true, "ancien échec sans compteur : 1 essai");
  assert.equal(sendsByItself(failedAt(RETRY_AFTER_MS + 1, 2), rule, NOW), true);
  assert.equal(sendsByItself(failedAt(RETRY_AFTER_MS + 1, MAX_TRIES), rule, NOW), false, "3 essais, on s'arrête");
  assert.equal(sendsByItself(failedAt(RETRY_AFTER_MS + 1, 1, INTERRUPTED), rule, NOW), false, "interrompu : jamais seul");
  assert.equal(sendsByItself(meeting({ deliveries: [{}] as never }), rule, NOW), false, "déjà envoyé à quelqu'un");
  assert.equal(sendsByItself(meeting({ endedAt: "2026-11-30T09:00:00Z" }), rule, NOW), false, "avant le réglage");
});
