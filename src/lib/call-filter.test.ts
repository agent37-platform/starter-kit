import { test } from "node:test";
import assert from "node:assert/strict";
import { worthListing } from "./call-filter.ts";
import type { CallRecord } from "./voice.ts";

const call = (over: Partial<CallRecord>): CallRecord => ({
  id: "c", expert: "djeneba", language: "fr", status: "ended", startedAt: "2026-11-30T10:23:00Z", endedAt: "2026-11-30T10:23:08Z",
  durationSeconds: 8, subject: null, summary: [], subjectPending: false, ...over,
});

test("an 8-second call with nothing in it is not listed (30/11)", () => {
  assert.equal(worthListing(call({})), false);
  assert.equal(worthListing(call({ status: "failed", durationSeconds: 3 })), false);
  assert.equal(worthListing(call({ durationSeconds: null })), false, "duration read from start and end");
  assert.equal(worthListing(call({ subjectPending: true })), false, "nothing will come from 8 s");
});

test("a real call stays", () => {
  assert.equal(worthListing(call({ durationSeconds: 15 })), true);
  assert.equal(worthListing(call({ subject: "Point recrutement" })), true);
  assert.equal(worthListing(call({ summary: ["Relancer Aïcha"] })), true);
  assert.equal(worthListing(call({ transcript: [{ who: "expert", text: "Bonjour" }] })), true);
  assert.equal(worthListing(call({ status: "open", durationSeconds: null, endedAt: null })), true);
  assert.equal(worthListing(call({ durationSeconds: null, endedAt: null })), true, "unknown length: shown");
});
