import assert from "node:assert/strict";
import { test } from "node:test";
import { audienceFromPicks } from "./audience.ts";
import { groupMeetings, statusLine, whenOf } from "./groups.ts";
import type { MeetingStatus, MeetingView } from "./view.ts";

const view = (id: string, status: MeetingStatus, extra: Partial<MeetingView> = {}): MeetingView => ({
  id,
  link: "https://meet.google.com/abc-defg-hij",
  platform: "meet",
  status,
  createdAt: "2026-12-01T10:00:00Z",
  joinedAt: "2026-12-01T10:00:00Z",
  endedAt: null,
  participants: [],
  minutes: null,
  byline: null,
  event: null,
  deliveries: [],
  lastFailure: null,
  origin: null,
  ...extra,
});

test("réunions : trois blocs, à venir laissées de côté, vides en dernier", () => {
  const g = groupMeetings([
    view("a", "empty"),
    view("b", "to_send"),
    view("c", "sent"),
    view("d", "not_admitted"),
    view("e", "scheduled"),
    view("f", "stalled"),
    view("g", "writing"),
  ]);
  assert.deepEqual(g.todo.map((m) => m.id), ["b", "f", "g"]);
  assert.deepEqual(g.sent.map((m) => m.id), ["c"]);
  assert.deepEqual(g.none.map((m) => m.id), ["d", "a"]);
});

test("réunions : colonne de gauche et ligne d'état", () => {
  const now = new Date("2026-12-01T22:00:00Z");
  assert.deepEqual(whenOf("2026-12-01T15:31:00Z", now, "UTC"), { main: "15:31", sub: "Aujourd’hui" });
  assert.deepEqual(whenOf("2026-11-30T09:00:00Z", now, "UTC"), { main: "09:00", sub: "Hier" });
  assert.deepEqual(whenOf("2026-11-23T08:23:00Z", now, "UTC"), { main: "23 nov.", sub: "08:23" });
  const sent = view("s", "sent", { deliveries: [{ id: "d", at: "2026-11-23T10:14:00Z", sender: "expert", from: null, to: ["a@b.co", "c@d.co"] }] });
  assert.equal(statusLine(sent, now, "UTC").text, "Envoyé à 2 personnes le 23 nov. à 10:14");
  assert.equal(statusLine(view("x", "stalled"), now).text, "Compte rendu pas encore rédigé");
  assert.equal(statusLine(view("y", "not_admitted", { byline: { expert: "Djénéba" } as MeetingView["byline"] }), now).text, "Djénéba n’a pas été admise dans la réunion");
});

test("envoi : cases cochées une à une, groupe entier envoyé comme groupe", () => {
  const sources = { me: "moi@unifood.ci", company: ["a@unifood.ci", "b@unifood.ci"], participants: ["k@exelite.ci", "a@unifood.ci"] };
  const all = new Set(["moi@unifood.ci", "a@unifood.ci", "b@unifood.ci", "k@exelite.ci"]);
  assert.deepEqual(audienceFromPicks(all, sources), { me: true, company: true, participants: true, emails: [] });
  assert.deepEqual(audienceFromPicks(new Set(["k@exelite.ci", "b@unifood.ci"]), sources, ["z@x.co"]), {
    me: false,
    company: false,
    participants: false,
    emails: ["b@unifood.ci", "k@exelite.ci", "z@x.co"],
  });
  assert.deepEqual(audienceFromPicks(new Set(["k@exelite.ci", "a@unifood.ci"]), sources).participants, true);
});
