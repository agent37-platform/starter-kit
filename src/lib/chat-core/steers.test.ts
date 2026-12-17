import assert from "node:assert/strict";
import { test } from "node:test";
import { takeUnread, type Queued } from "./steers.ts";

const q = (id: string, content: string, settings = { model: "x" }): Queued<{ model?: string }> => ({ user: { id, role: "user", content }, settings });

test("glissés non lus qui correspondent : leurs propres bulles, retirées de la liste", () => {
  const steered = [q("s1", "Ajoute 2025"), q("s2", "Et 2026")];
  const out = takeUnread(steered, "Et 2026", {});
  assert.deepEqual(out.map((x) => x.user.id), ["s2"]);
  assert.deepEqual(steered.map((x) => x.user.id), ["s1"]);
});

test("plusieurs non lus : les derniers, dans l'ordre", () => {
  const steered = [q("s1", "A"), q("s2", "B"), q("s3", "C")];
  assert.deepEqual(takeUnread(steered, "B\nC", {}).map((x) => x.user.id), ["s2", "s3"]);
});

test("texte qui ne correspond à rien : une bulle avec ce texte, réglages du dernier glissé", () => {
  const steered = [q("s1", "A", { model: "m1" })];
  const out = takeUnread(steered, "  autre chose ", {});
  assert.equal(out.length, 1);
  assert.equal(out[0].user.content, "autre chose");
  assert.deepEqual(out[0].settings, { model: "m1" });
  assert.equal(steered.length, 1);
});

test("aucun glissé connu (tour rejoint) : réglages vides", () => {
  assert.deepEqual(takeUnread([], "X", {})[0].settings, {});
});
