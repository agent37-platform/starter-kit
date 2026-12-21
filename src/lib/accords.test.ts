import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { accordByline, accordLabel, addAccord, afterKept, ACCORDS_MAX, dayHeading, filterAccords, inForce, parseAccords, revokedLabels, serializeAccords, standingAccords, type Accord } from "./accords.ts";

const a = (at: string, choice: Accord["choice"], label = "Mails à x", profile = "unifood__koffi", by: string | null = "Aïcha Koné"): Accord => ({ at, profile, choice, label, by });

describe("accords (historique, Leslie 10/12)", () => {
  it("relit le fichier, écarte ce qui est abîmé, et un fichier illisible vaut un historique vide", () => {
    const list = [a("2026-12-10T09:41:00Z", "always"), a("2026-12-09T16:20:00Z", "deny", "Publier sur LinkedIn")];
    assert.deepEqual(parseAccords(serializeAccords(list)), list);
    assert.deepEqual(parseAccords(JSON.stringify({ accords: [list[0], { at: "x", profile: "p", choice: "always", label: "l" }, { ...list[1], profile: "../x" }] })), [list[0]]);
    assert.deepEqual(parseAccords("pas du json"), []);
    assert.deepEqual(parseAccords(null), []);
  });

  it("la clé d'un accord est la première ligne de la carte", () => {
    assert.equal(accordLabel("  Envoyer un message avec Gmail : a@b.ci\nObjet : x "), "Envoyer un message avec Gmail : a@b.ci");
    assert.equal(accordLabel("  \n"), null);
    assert.equal(accordLabel(3), null);
  });

  it("le plus récent d'abord, borné", () => {
    let l: Accord[] = [];
    for (let i = 0; i < ACCORDS_MAX + 3; i++) l = addAccord(l, a(new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString(), "once", `x${i}`));
    assert.equal(l.length, ACCORDS_MAX);
    assert.equal(l[0].label, `x${ACCORDS_MAX + 2}`);
  });

  it("un « Toujours » retiré ensuite n'est plus en vigueur, ni au-dessus de la barre de cet Expert", () => {
    const list = [a("2026-12-10T10:12:00Z", "revoked"), a("2026-12-03T09:00:00Z", "always"), a("2026-12-09T11:05:00Z", "always", "Routine vendredi")];
    assert.deepEqual(standingAccords(list).map((x) => x.label), ["Routine vendredi"]);
    assert.deepEqual([...revokedLabels(list, "unifood__koffi")], ["Mails à x"]);
    assert.deepEqual([...revokedLabels(list, "unifood__fatima")], []);
    assert.equal(inForce(list, list[1]), false);
    assert.equal(inForce(list, list[2]), true);
    // Réautorisé après le retrait : de nouveau en vigueur.
    const again = addAccord(list, a("2026-12-10T11:00:00Z", "always"));
    assert.deepEqual([...revokedLabels(again, null)], []);
  });

  it("filtre par Expert et par réponse", () => {
    const list = [a("2026-12-10T10:00:00Z", "once"), a("2026-12-10T09:00:00Z", "deny", "y", "unifood__fatima")];
    assert.equal(filterAccords(list, "unifood__fatima", "all").length, 1);
    assert.equal(filterAccords(list, null, "once").length, 1);
    assert.equal(filterAccords(list, "unifood__koffi", "deny").length, 0);
  });

  it("titres de jour et ligne « par qui, à quelle heure »", () => {
    const now = Date.parse("2026-12-10T12:00:00Z");
    assert.equal(dayHeading("2026-12-10T08:00:00Z", now, "UTC"), "Aujourd’hui");
    assert.equal(dayHeading("2026-12-09T08:00:00Z", now, "UTC"), "Hier");
    assert.equal(dayHeading("2026-12-08T08:00:00Z", now, "UTC"), "8 décembre");
    assert.equal(accordByline(a("2026-12-10T09:41:00Z", "always"), "UTC"), "Autorisé par Aïcha Koné à 09:41");
    assert.equal(accordByline(a("2026-12-10T10:12:00Z", "revoked", "x", "p", null), "UTC"), "Retiré à 10:12");
  });

  it("« Autorisation retirée » seulement après l’écriture réussie, sinon une erreur", async () => {
    const said: string[] = [];
    let keep!: (ok: boolean) => void;
    const pending = afterKept(new Promise<boolean>((r) => (keep = r)), () => said.push("retirée"), () => said.push("erreur"));
    assert.equal(said.length, 0);
    keep(false);
    await pending;
    assert.deepEqual(said, ["erreur"]);
    await afterKept(Promise.resolve(true), () => said.push("retirée"), () => said.push("erreur"));
    assert.deepEqual(said, ["erreur", "retirée"]);
  });
});
