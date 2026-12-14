import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { namesNote, renamesOf, withNewNames } from "./expert-renames.ts";

describe("expert renames", () => {
  const r = renamesOf([
    { displayName: "Alma", defaultName: "Djénéba", driveFolder: "Djénéba" },
    { displayName: "Victor", defaultName: "Kouassi", driveFolder: "Kouassi" },
    { displayName: "Fatima", defaultName: "Fatima", driveFolder: "Fatima" },
  ]);
  it("keeps only the Experts renamed", () => {
    assert.equal(r.length, 2);
    assert.deepEqual(r[0].old, ["Djénéba", "Djeneba"]);
  });
  it("replaces the old name, accented or not, as a whole word", () => {
    assert.equal(withNewNames("Votre journée (Djénéba), 11 déc.", r), "Votre journée (Alma), 11 déc.");
    assert.equal(withNewNames("Veille de Djeneba", r), "Veille d’Alma");
    assert.equal(withNewNames("Routines de Kouassi", r), "Routines de Victor");
    assert.equal(withNewNames("Kouassi relance les devis", r), "Victor relance les devis");
    assert.equal(withNewNames("Kouassiland", r), "Kouassiland");
    assert.equal(withNewNames("Plan de Fatima", r), "Plan de Fatima");
  });
  it("renames a routine's consigne too", () => {
    assert.equal(withNewNames("Prépare le point du matin pour Kouassi : relances et devis.", r), "Prépare le point du matin pour Victor : relances et devis.");
  });
  it("never renames the person a consigne is about", () => {
    assert.equal(withNewNames("Chaque lundi, envoie le devis à M. Kouassi", r), "Chaque lundi, envoie le devis à M. Kouassi");
  });
});

describe("a person who bears the Expert's former name", () => {
  const r = renamesOf([
    { displayName: "Victor", defaultName: "Kouassi", driveFolder: "Kouassi" },
    { displayName: "Yao", defaultName: "Fatou", driveFolder: "Fatou" },
    { displayName: "Alma", defaultName: "Djénéba", driveFolder: "Djénéba" },
    { displayName: "Djénéba", defaultName: "Koffi", driveFolder: "Koffi" },
  ]);
  it("is never renamed", () => {
    assert.equal(withNewNames("Envoyer le devis à M. Kouassi", r), "Envoyer le devis à M. Kouassi");
    assert.equal(withNewNames("Rappeler Mme Kouassi demain", r), "Rappeler Mme Kouassi demain");
    assert.equal(withNewNames("Kouassi Konan Jean a appelé", r), "Kouassi Konan Jean a appelé");
    assert.equal(withNewNames("Devis de Kouassi relu", r), "Devis de Victor relu");
  });
  it("is never renamed after a first name", () => {
    assert.equal(withNewNames("Facture Jean Kouassi", r), "Facture Jean Kouassi");
    assert.equal(withNewNames("Appeler Konan Kouassi demain", r), "Appeler Konan Kouassi demain");
    assert.equal(withNewNames("Relance Jean Kouassi", r), "Relance Jean Kouassi");
    assert.equal(withNewNames("Relance Kouassi", r), "Relance Victor");
    assert.equal(withNewNames("Point du jour. Kouassi prépare les devis", r), "Point du jour. Victor prépare les devis");
  });
  it("elides as French does, and renames once", () => {
    assert.equal(withNewNames("Veille de Fatou", r), "Veille de Yao");
    assert.equal(withNewNames("Koffi et Djénéba", r), "Djénéba et Alma");
  });
});

describe("a routine's consigne", () => {
  const r = renamesOf([{ displayName: "Victor", defaultName: "Kouassi", driveFolder: "Kouassi" }]);
  it("is shown as written, with the new name said under it", () => {
    assert.equal(namesNote("Relance Kouassi avant midi", r), "Kouassi s’appelle désormais Victor.");
    assert.equal(namesNote("Relance Kouassiville", r), null);
    assert.equal(namesNote("Point du jour", r), null);
  });
});
