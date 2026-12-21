import assert from "node:assert/strict";
import { describe, it, test } from "node:test";

import { liveOf, parseChoice, parseExpertScenarios, raises, scenariosFor, SCENARIOS } from "./training.ts";

describe("entraînement", () => {
  it("donne à chaque cycle ses scénarios, à Djénéba les siens, rien à Yélé", () => {
    assert.deepEqual(scenariosFor("kouassi", "Commercial").map((s) => s.id), ["pitch", "prospection", "negociation", "impaye"]);
    assert.deepEqual(scenariosFor("alioune", "Investissement").map((s) => s.id), ["investisseur", "comite"]);
    assert.deepEqual(scenariosFor("djeneba", null).map((s) => s.id), ["media", "investisseur", "conseil"]);
    assert.ok(scenariosFor("inconnu", null).length > 0, "un Expert sans cycle connu a quand même des scénarios");
    assert.deepEqual(scenariosFor("yele", null), []);
  });

  it("relit ce que le navigateur envoie, borné, et refuse sans nom ni situation", () => {
    const f = parseChoice({ label: "Pitch", goal: "Un rendez-vous", difficulty: "x", persona: { name: "  Moussa ", decor: "../etc", objections: ["a", 3, "b"] } }, 1000);
    assert.equal(f?.persona.name, "Moussa");
    assert.equal(f?.persona.decor, "bureau");
    assert.deepEqual(f?.persona.objections, ["a", "b"]);
    assert.equal(f?.difficulty, "realiste");
    assert.equal(f!.until > f!.startedAt, true);
    assert.equal(parseChoice({ label: "Pitch", persona: {} }, 1), null);
    assert.equal(parseChoice({ persona: { name: "A" } }, 1), null);
  });

  it("lit les scénarios que l'Expert a écrits, avec ses noms de champs en français", () => {
    const list = parseExpertScenarios({ scenarios: [{ id: "hotel", titre: "Vendre à un hôtel", objectif: "Un essai", client: { nom: "Mme Aka", métier: "Gérante", décor: "bureau", objections: ["Trop cher"] } }, { titre: "sans client" }] });
    assert.equal(list.length, 1);
    assert.equal(list[0].id, "expert-hotel");
    assert.equal(list[0].persona.role, "Gérante");
  });

  it("suit les objections, le temps de parole et les questions", () => {
    assert.equal(raises("Bon, au marché on me la fait à moitié prix", "Au marché c'est moitié prix"), true);
    const objs = SCENARIOS.pitch.persona.objections;
    const lines = [
      { who: "member" as const, text: "Bonjour Moussa, comment se passent vos ventes en ce moment ?", at: 5 },
      { who: "expert" as const, text: "Ça va, mais c'est trop cher chez vous.", at: 12 },
      { who: "member" as const, text: "Je comprends, regardons ensemble combien de temps l'outil dure, il tient trois ans au lieu d'un.", at: 20 },
      { who: "expert" as const, text: "Trois ans ? Et la livraison alors ?", at: 30 },
    ];
    const l = liveOf(lines, objs, 40);
    assert.equal(l.objections.find((o) => o.text === "C'est trop cher")?.state, "traitee");
    assert.equal(l.questions, 1);
    assert.ok(l.memberShare > 50);
    assert.ok(l.score > 40);
    assert.equal(liveOf([], objs, 0).score, 0);
  });
});

test("critères : question piège bien répondue, objection en cours, prix annoncé trop tôt", () => {
  const lines = [
    { who: "member" as const, at: 1, text: "Bonjour, notre prix est de 50 000 FCFA" },
    { who: "expert" as const, at: 5, text: "Pourquoi je vous ferais confiance ?" },
    { who: "member" as const, at: 9, text: "Parce que trois boutiques du marché nous font confiance depuis deux ans déjà" },
    { who: "expert" as const, at: 14, text: "C'est trop cher pour moi" },
  ];
  const c = Object.fromEntries(liveOf(lines, ["C'est trop cher"], 20).criteria.map((x) => [x.id, x.state]));
  assert.equal(c.pieges, "ok");
  assert.equal(c.objections, "travail");
  assert.equal(c.prix, "travail");
  assert.equal(c.questions, "attente");
});
