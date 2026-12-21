import assert from "node:assert/strict";
import { test } from "node:test";
import { decide, decisionMessage, evolutionPath, evolutionSteps, parseEvolution, serializeEvolution } from "./evolutions.ts";

const RAW = JSON.stringify({
  id: "commandes-filtres",
  titre: "Commandes : filtrer par client et par date",
  expert: "unifood__koffi",
  session: "s42",
  demande_par: "Aïcha Diabaté",
  changements: ["Deux filtres en haut de la page", "Le nombre de commandes trouvées"],
  avant: "~/Livrables/Evolutions/commandes-filtres/avant.png",
  apres: "~/Livrables/Evolutions/commandes-filtres/apres.png",
  code: "~/Livrables/Evolutions/commandes-filtres/code.zip",
  developpeur: { nom: "Moussa Bamba", email: "Moussa@Unifood.ci" },
  etat: "a-valider",
  perso: "gardé",
});

test("the file as the Expert writes it", () => {
  const e = parseEvolution(RAW)!;
  assert.equal(e.title, "Commandes : filtrer par client et par date");
  assert.equal(e.developer?.email, "moussa@unifood.ci");
  assert.equal(e.state, "a-valider");
  assert.equal(evolutionPath(e.id), "~/Livrables/Evolutions/commandes-filtres/evolution.json");
  assert.deepEqual(evolutionSteps(e).map((s) => s.status), ["done", "done", "current", "todo"]);
  assert.equal(evolutionSteps(e)[2].label, "Votre validation");
});

test("unusable files and paths that leave the drive", () => {
  assert.equal(parseEvolution("pas du json"), null);
  assert.equal(parseEvolution(JSON.stringify({ id: "x/../y", titre: "t" })), null);
  const e = parseEvolution(JSON.stringify({ id: "abc", titre: "t", avant: "~/Livrables/../.hermes/x", lien: "javascript:alert(1)" }))!;
  assert.equal(e.before, null);
  assert.equal(e.link, null);
});

test("a decision is written back with the Expert's own keys kept", () => {
  const e = parseEvolution(RAW)!;
  const d = decide(e, "valider", "Moussa Bamba", "", new Date("2026-12-03T15:42:00Z"));
  assert.equal(d.state, "validee");
  const back = JSON.parse(serializeEvolution(d, RAW));
  assert.equal(back.etat, "validee");
  assert.equal(back.decide_par, "Moussa Bamba");
  assert.equal(back.perso, "gardé");
  assert.deepEqual(evolutionSteps(d).map((s) => s.status), ["done", "done", "done", "current"]);
  assert.match(decisionMessage(e, "valider", null), /tu peux l'envoyer à Moussa Bamba/);
  assert.match(decisionMessage(e, "modifier", "Garder le tri par date"), /Garder le tri par date/);
});
