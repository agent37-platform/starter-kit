import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { boardOfCall, noteCount, parseBoard } from "./whiteboard.ts";

describe("tableau blanc", () => {
  it("relit le fichier de l'Expert, en français ou en anglais, et laisse de côté ce qui ne tient pas", () => {
    const b = parseBoard({ titre: "Plan 2027", cadres: [{ type: "Décisions", notes: [{ texte: "Ouvrir San-Pedro", par: "Le DG", nouveau: true }, { texte: "" }, "Recruter deux commerciaux"] }, { type: "inconnu", titre: "Divers", notes: [] }, 3] }, 10);
    assert.equal(b?.title, "Plan 2027");
    assert.equal(b?.frames[0].kind, "decisions");
    assert.equal(b?.frames[0].notes.length, 2);
    assert.equal(b?.frames[0].notes[0].fresh, true);
    assert.equal(b?.frames[1].kind, "libre");
    assert.equal(noteCount(b), 2);
    assert.equal(parseBoard({}, 1), null);
    assert.equal(parseBoard("x", 1), null);
  });

  it("prend le tableau changé pendant l'appel, jamais un ancien", () => {
    const entries = [
      { name: "vieux.json", type: "file", modified: 1000 },
      { name: "appel.json", type: "file", modified: 500_000 },
      { name: "notes.md", type: "file", modified: 600_000 },
    ];
    assert.equal(boardOfCall(entries, 400_000)?.name, "appel.json");
    assert.equal(boardOfCall(entries, 900_000), null);
  });
});

it("lit ce que l'Expert dessine : barré, entouré, à décider, dessin connu seulement", () => {
  const b = parseBoard({ titre: "x", cadres: [{ type: "Schéma", notes: [{ texte: "Abidjan", dessin: "Boutique", fleche: "on copie" }, { texte: "3 ans", barre: true, entoure: "oui", dessin: "<svg>" }, { texte: "Chef", incertain: true }] }] }, 0)!;
  assert.equal(b.frames[0].kind, "schema");
  const [a, c, d] = b.frames[0].notes;
  assert.deepEqual([a.drawing, a.arrow, a.struck], ["boutique", "on copie", false]);
  assert.deepEqual([c.struck, c.circled, c.drawing], [true, false, null]);
  assert.equal(d.unsure, true);
});
