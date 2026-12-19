import assert from "node:assert/strict";
import { test } from "node:test";
import { matchesRoutine, searchRoutines } from "./routine-search.ts";

const r = (name: string, task = "", summary = "") => ({ name, task, summary });

test("every word typed must be found, accents and case aside", () => {
  const invite = r("Invitation à l'atelier", "Envoie chaque jour ouvré à 16h l’invitation aux ateliers Flexibles.");
  assert.ok(matchesRoutine(invite, "invitation"));
  assert.ok(matchesRoutine(invite, "ATELIER flexibles"));
  assert.ok(matchesRoutine(invite, "l'invitation"));
  assert.ok(!matchesRoutine(invite, "invitation facture"));
});

test("a routine shipped with an Expert is found by the plain sentence the member sees", () => {
  const brief = r("Factures CIE et SODECI", "Tu es Rokia. Ouvre skill_view(factures) puis …");
  assert.ok(matchesRoutine(brief, "electricite"));
  assert.ok(!matchesRoutine(brief, "skill_view"));
});

test("the Expert's name counts, an empty search keeps everything", () => {
  const list = [r("Point de fin de journée"), r("Relance des devis", "Relance les devis non signés.")];
  assert.equal(searchRoutines(list, "  ").length, 2);
  assert.deepEqual(searchRoutines(list, "devis").map((x) => x.name), ["Relance des devis"]);
  assert.equal(searchRoutines(list, "victor", "Victor").length, 2);
});
