import assert from "node:assert/strict";
import { test } from "node:test";

import { deployPhase, parseDeployStatus, parsePlatform, plannedNotice } from "./deploy-status.ts";

test("nothing to show while the version holds and no update runs", () => {
  assert.equal(deployPhase("abc", { version: "abc", maintenance: false, planned: null }), "idle");
  assert.equal(deployPhase(null, null), "idle");
});

test("an update in progress wins, even once the new version is out", () => {
  assert.equal(deployPhase("abc", { version: "abc", maintenance: true, planned: null }), "maintenance");
  assert.equal(deployPhase("abc", { version: "def", maintenance: true, planned: null }), "maintenance");
});

test("a new version after the update asks to refresh, not before the first reading", () => {
  assert.equal(deployPhase("abc", { version: "def", maintenance: false, planned: null }), "updated");
  assert.equal(deployPhase(null, { version: "def", maintenance: false, planned: null }), "idle");
});

test("only a well-formed answer counts", () => {
  assert.deepEqual(parseDeployStatus({ version: "v1", maintenance: true }), { version: "v1", maintenance: true, planned: null });
  assert.deepEqual(parseDeployStatus({ version: "v1", maintenance: "yes" }), { version: "v1", maintenance: false, planned: null });
  assert.deepEqual(parseDeployStatus({ version: "v1", planned: { startsAt: 1, endsAt: 2 } }), { version: "v1", maintenance: false, planned: { startsAt: 1, endsAt: 2 } });
  assert.equal(parseDeployStatus({ maintenance: true }), null);
  assert.equal(parseDeployStatus("<html>"), null);
  assert.equal(parseDeployStatus(null), null);
});

const START = Date.parse("2026-12-02T22:00:00Z");
const END = Date.parse("2026-12-02T23:30:00Z");

test("the back office's platform block: a missing or malformed planned maintenance is none", () => {
  assert.deepEqual(parsePlatform({ maintenance: true }), { maintenance: true, planned: null });
  assert.deepEqual(parsePlatform({ maintenance: false, plannedMaintenance: null }), { maintenance: false, planned: null });
  assert.deepEqual(parsePlatform(undefined), { maintenance: false, planned: null });
  assert.deepEqual(parsePlatform({ plannedMaintenance: { startsAt: "demain", endsAt: "2026-12-02T23:30:00Z" } }).planned, null);
  assert.deepEqual(parsePlatform({ plannedMaintenance: { startsAt: "2026-12-02T23:30:00Z", endsAt: "2026-12-02T22:00:00Z" } }).planned, null);
  assert.deepEqual(parsePlatform({ plannedMaintenance: { startsAt: "2026-12-02T22:00:00Z", endsAt: "2026-12-02T23:30:00Z" } }), {
    maintenance: false,
    planned: { startsAt: START, endsAt: END },
  });
});

test("before the start: the day and both times, in the member's time zone", () => {
  const n = plannedNotice({ startsAt: START, endsAt: END }, START - 3_600_000, "UTC");
  assert.equal(n?.text, "Maintenance prévue le mercredi 2 décembre de 22:00 à 23:30 : l’app sera indisponible quelques instants.");
  assert.equal(n?.key, "2026-12-02T22:00:00.000Z");
  const paris = plannedNotice({ startsAt: START, endsAt: END }, START - 3_600_000, "Europe/Paris");
  assert.equal(paris?.text, "Maintenance prévue le mercredi 2 décembre de 23:00 à 00:30 : l’app sera indisponible quelques instants.");
});

test("during the window: until when; after the end: nothing", () => {
  assert.equal(plannedNotice({ startsAt: START, endsAt: END }, START, "UTC")?.text, "Maintenance en cours jusqu’à 23:30.");
  assert.equal(plannedNotice({ startsAt: START, endsAt: END }, END, "UTC"), null);
  assert.equal(plannedNotice(null, START, "UTC"), null);
});

test("one key per maintenance, the same before and during", () => {
  const before = plannedNotice({ startsAt: START, endsAt: END }, START - 1, "UTC");
  const during = plannedNotice({ startsAt: START, endsAt: END }, START + 1, "UTC");
  assert.equal(before?.key, during?.key);
});
