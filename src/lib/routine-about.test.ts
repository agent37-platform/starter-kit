import assert from "node:assert/strict";
import { test } from "node:test";

import { aboutRoutine, isExpertBrief, isRetiredOffer, routineWhat } from "./routine-about.ts";

const r = (name: string, task: string, summary = "") => ({ name, task, summary });
const BRIEF = 'Tu es Djénéba. Regarde les réunions de l\'agenda. Charge la compétence `x` (`skill_view("a", "references/x/SKILL.md")`).';

test("a shipped routine reads as one plain sentence, whatever the apostrophe or the Expert's suffix", () => {
  assert.match(aboutRoutine(r("Après chaque réunion", BRIEF)), /^Dès qu’une réunion est finie/);
  assert.match(aboutRoutine(r("Ce que j’ai repéré (Alma)", BRIEF)), /^Vous signale/);
});

test("an unknown shipped routine falls back to its first readable sentence, never a skill or a path", () => {
  const about = aboutRoutine(r("Routine inconnue", BRIEF));
  assert.equal(about, "Regarde les réunions de l'agenda.");
});

test("a member's own task is never replaced, even under a known name", () => {
  assert.equal(aboutRoutine(r("Point du lundi", "Envoie-moi les ventes du week-end. Ajoute les retours.")), "Envoie-moi les ventes du week-end.");
  assert.equal(isExpertBrief("Envoie-moi les ventes."), false);
});

test("a withdrawn routine is no longer offered, but one turned on stays", () => {
  assert.equal(isRetiredOffer({ name: "Conseil des ministres (Djénéba)", suggested: true }), true);
  assert.equal(isRetiredOffer({ name: "Conseil des ministres", suggested: false }), false);
  assert.equal(isRetiredOffer({ name: "Point du lundi", suggested: true }), false);
});

test("the sheet shows a member's own task whole, a shipped one as its plain sentence", () => {
  const own = "Envoie-moi les ventes du week-end. Ajoute les retours.\nCompare à la semaine passée.";
  assert.equal(routineWhat(r("Point du lundi", own)), own);
  assert.match(routineWhat(r("Après chaque réunion", BRIEF)), /^Dès qu’une réunion est finie/);
  assert.equal(routineWhat(r("Sans consigne", "  ", "Le résumé.")), "Le résumé.");
});

test("the five shared routines withdrawn on 19/12 are no longer offered, one turned on stays", () => {
  for (const name of ["Préparer demain (Adjoua)", "Échéances à 7 jours (Rokia)", "Bilan du mois (Awa)", "Veille de la semaine (Ali)", "Trois actions pour vos objectifs (Yao)"]) {
    assert.ok(isRetiredOffer({ name, suggested: true }), name);
    assert.ok(!isRetiredOffer({ name, suggested: false }), name);
  }
  for (const name of ["Point de fin de journée (Adjoua)", "Point du lundi (Awa)", "Ce qui attend une réponse (Ali)"]) assert.ok(!isRetiredOffer({ name, suggested: true }), name);
});
