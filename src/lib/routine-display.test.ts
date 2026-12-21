import assert from "node:assert/strict";
import { test } from "node:test";
import { plainLine, routineTitle } from "./routine-display.ts";

test("a name loses the company or Expert in capitals and the hour already on screen", () => {
  assert.equal(routineTitle("SACRI – Plannings à jour avant la réunion du lundi 9h (lundi 6h30)"), "Plannings à jour avant la réunion du lundi 9h");
  assert.equal(routineTitle("VICTOR – Réponse continue aux e-mails reçus sur victor@ (toutes les 10 min)"), "Réponse continue aux e-mails reçus sur victor@");
  assert.equal(routineTitle("Récap hebdo performance commerciaux à Mme Bocoum (lundi 7h)"), "Récap hebdo performance commerciaux à Mme Bocoum");
  assert.equal(routineTitle("Rapport du jour aux commerciaux (16h00, jours ouvrés)"), "Rapport du jour aux commerciaux");
  assert.equal(routineTitle("Tableau de bord rapports commerciaux – mise à jour 10 min"), "Tableau de bord rapports commerciaux");
  assert.equal(routineTitle("Bilan individuel de la semaine aux commerciaux (samedi 17h)"), "Bilan individuel de la semaine aux commerciaux");
});

test("a name without any of it stays as written", () => {
  for (const n of ["Point de fin de journée", "Factures CIE et SODECI", "Relance des clients (export)", "Veille - concurrents", "PME – X"])
    assert.equal(routineTitle(n), n);
});

test("the sentence loses identifiers, the « Tâche : » mark and the rhythm said beside it", () => {
  assert.equal(
    plainLine("Toutes les 10 minutes, lis les boîtes victor@sacri-ci.com (account ca_g03YgkBsMXXC) et alma@sacri-ci.com (account ca_V8cAeCWk9bAp, lecture seule), pour les fiches."),
    "Lis les boîtes victor@sacri-ci.com et alma@sacri-ci.com, pour les fiches."
  );
  assert.equal(
    plainLine("Tâche : tenir à jour le classeur Excel des rapports commerciaux (formulaire Jotform 263473912969573)."),
    "Tenir à jour le classeur Excel des rapports commerciaux."
  );
  assert.equal(plainLine("Chaque lundi, récap de la semaine écoulée."), "Récap de la semaine écoulée.");
  assert.equal(plainLine("Lundi 6h30 et 6h40 (Africa/Abidjan) : mets à jour les plannings."), "Mets à jour les plannings.");
  assert.equal(plainLine("Résume la journée : ce qui a été fait."), "Résume la journée : ce qui a été fait.");
});
