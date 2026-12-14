import assert from "node:assert/strict";
import { test } from "node:test";
import { dayLines, messageDay, messageTime } from "./message-times.ts";

const TZ = "Africa/Abidjan";
const at = (iso: string) => Date.parse(iso);
const now = at("2026-12-13T15:00:00Z");

test("l'heure d'un message en français", () => {
  assert.equal(messageTime(at("2026-12-13T14:05:00Z"), TZ), "14 h 05");
  assert.equal(messageTime(at("2026-12-13T07:30:00Z"), TZ), "7 h 30");
  assert.equal(messageTime(at("2026-12-13T14:05:00Z"), "Europe/Paris"), "15 h 05");
});

test("le jour : Aujourd'hui, Hier, sinon la date", () => {
  assert.equal(messageDay(at("2026-12-13T08:00:00Z"), now, TZ), "Aujourd’hui");
  assert.equal(messageDay(at("2026-12-12T23:59:00Z"), now, TZ), "Hier");
  assert.equal(messageDay(at("2026-12-10T09:00:00Z"), now, TZ), "10 déc.");
  assert.equal(messageDay(at("2025-12-10T09:00:00Z"), now, TZ), "10 déc. 2025");
});

test("une ligne seulement quand le jour change, les messages sans heure ignorés", () => {
  const lines = dayLines([at("2026-12-12T10:00:00Z"), null, at("2026-12-12T18:00:00Z"), at("2026-12-13T09:00:00Z"), at("2026-12-13T10:00:00Z")], now, TZ);
  assert.deepEqual(lines, ["Hier", null, null, "Aujourd’hui", null]);
});
