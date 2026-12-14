import assert from "node:assert/strict";
import { test } from "node:test";

import { NO_MARKS } from "./chat-marks.ts";
import { isUpdatesHost, teamProposals, unreadUpdates, updatesHost, updatesMode, updatesSpaces } from "./team-updates.ts";

type E = { agentId: string; profileId: string; catalogueKey: string | null; displayName: string };
const dje: E = { agentId: "a1", profileId: "unifood__djeneba", catalogueKey: "djeneba", displayName: "Aminata" };
const fat: E = { agentId: "a1", profileId: "unifood__fatima", catalogueKey: "fatima", displayName: "Fatima" };
const kof: E = { agentId: "a1", profileId: "unifood__koffi", catalogueKey: null, displayName: "Koffi" };
const team = [fat, dje, kof];

const run = (id: string, at: number, extra: Record<string, unknown> = {}) => ({ session_id: id, title: id, routine: "Veille", last_active: at, ...extra });

test("Djénéba is found by her catalogue key or profile, never her display name", () => {
  assert.equal(isUpdatesHost(dje), true);
  assert.equal(isUpdatesHost({ profileId: "x__djeneba" }), true);
  assert.equal(isUpdatesHost({ profileId: "x__koffi", catalogueKey: null }), false);
  assert.equal(updatesHost(team), dje);
  assert.equal(updatesHost([fat, kof]), null);
});

test("only Djénéba shows Updates, for the whole team", () => {
  assert.deepEqual(updatesMode(team, "a1", dje.profileId), { show: true, team: true });
  assert.deepEqual(updatesMode(team, "a1", fat.profileId), { show: false, team: false });
  assert.deepEqual(updatesMode(team, "a1", null), { show: false, team: false });
  assert.deepEqual(updatesSpaces(team, "a1", dje.profileId), team);
  assert.deepEqual(updatesSpaces(team, "a1", fat.profileId), []);
});

test("without Djénéba, each Expert keeps its own Updates", () => {
  assert.deepEqual(updatesMode([fat, kof], "a1", fat.profileId), { show: true, team: false });
  assert.deepEqual(updatesSpaces([fat, kof], "a1", fat.profileId), [fat]);
});

test("proposals of every Expert, newest first, archived and background out", () => {
  const spaces = [
    { expert: fat, sessions: [run("f1", 100), run("f2", 300), { session_id: "f3", title: "Bonjour", last_active: 900 }] },
    { expert: dje, sessions: [run("d1", 200_000), run("d2", 50, { background: true })] },
    { expert: kof, sessions: [run("k1", 250)] },
  ];
  const marks = { ...NO_MARKS, archived: ["a1|unifood__koffi|k1"] };
  const all = teamProposals(spaces, marks);
  assert.deepEqual(all.map((p) => p.session.session_id), ["d1", "f2", "f1"]);
  assert.equal(all[1].expert, fat);
  assert.equal(all[1].key, "a1|unifood__fatima|f2");
});

test("taken up: still a card (a link), no longer fresh nor counted", () => {
  const spaces = [{ expert: fat, sessions: [run("f1", 100), run("f2", 300)] }, { expert: dje, sessions: [run("d1", 200)] }];
  const marks = { ...NO_MARKS, dug: ["a1|unifood__fatima|f2"], later: ["a1|unifood__djeneba|d1"] };
  assert.equal(teamProposals(spaces, marks).length, 3);
  assert.deepEqual(teamProposals(spaces, marks, { fresh: true }).map((p) => p.session.session_id), ["d1", "f1"]);
  const unread = new Set(["a1|unifood__fatima|f1", "a1|unifood__fatima|f2", "a1|unifood__djeneba|d1"]);
  assert.equal(unreadUpdates(spaces, marks, (k) => unread.has(k)), 1);
});
