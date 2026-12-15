import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { sketchBoard, textWidth, wrap, type SketchText } from "./board-sketch.ts";
import { DRAWINGS, FRAME_LOOK, parseBoard } from "./whiteboard.ts";

const board = (cadres: unknown[]) => parseBoard({ titre: "Ouvrir San-Pedro", cadres }, 0)!;
const texts = (b: ReturnType<typeof board>, narrow = false) => sketchBoard(b, narrow).items.filter((i): i is SketchText => i.kind === "text");

describe("tableau dessiné", () => {
  it("coupe aux mots, et un mot trop long sans rien perdre", () => {
    for (const s of ["visiter le local de San-Pedro jeudi matin", "x".repeat(80)]) {
      const lines = wrap(s, 31, 200);
      assert.ok(lines.every((l) => textWidth(l, 31) <= 200));
      assert.equal(lines.join("").replace(/ /g, ""), s.replace(/ /g, ""));
    }
  });

  it("un trait déjà posé garde sa clé et son tracé quand une note s'ajoute dessous", () => {
    const notes = [{ id: "a", texte: "Louer le local" }];
    const before = sketchBoard(board([{ id: "f", type: "actions", notes }]), false).items;
    const after = new Map(sketchBoard(board([{ id: "f", type: "actions", notes: [...notes, { id: "b", texte: "Recruter" }] }]), false).items.map((i) => [i.key, i]));
    for (const i of before) assert.deepEqual(after.get(i.key), i);
    assert.ok(after.size > before.length);
  });

  it("clés toutes différentes, aucune coordonnée perdue, rien ne sort du tableau, sur ordinateur comme sur téléphone", () => {
    const long = { texte: "Une note bien plus longue que les huit mots demandés à l'Expert", par: "La directrice", quand: "Avant la fin du mois" };
    const b = board([
      ...Object.keys(FRAME_LOOK).map((type) => ({ type, notes: [long, { texte: "40 clients", entoure: true }, { texte: "3 ans", barre: true }, { texte: "Chef d'agence", incertain: true }] })),
      ...[0, 5, 10].map((i) => ({ type: "schema", notes: DRAWINGS.slice(i, i + 5).map((dessin) => ({ texte: dessin, dessin, fleche: "puis" })) })),
    ]);
    for (const narrow of [false, true]) {
      const s = sketchBoard(b, narrow);
      assert.equal(new Set(s.items.map((i) => i.key)).size, s.items.length);
      for (const i of s.items) {
        if (i.kind === "text") {
          const w = textWidth(i.text, i.size) / (i.anchor === "middle" ? 2 : 1);
          assert.ok(i.x - (i.anchor === "middle" ? w : 0) >= 0 && i.x + w <= s.width, `${i.key} sort du tableau`);
          assert.ok(i.y <= s.height);
        } else {
          const n = (i.d.match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi) ?? []).map(Number);
          assert.ok(n.length >= 4 && n.every(Number.isFinite), i.key);
          assert.ok(n.every((v, k) => (k % 2 ? v >= -10 && v <= s.height + 10 : v >= -10 && v <= s.width + 10)), `${i.key} sort du tableau`);
        }
      }
    }
  });

  it("une action dit qui la fait ; une frise courte tient sur une ligne", () => {
    const b = board([{ type: "actions", notes: [{ texte: "l'annonce", par: "Djénéba" }] }, { type: "calendrier", notes: [{ texte: "le local", quand: "janvier" }, { texte: "ouverture", quand: "mars" }] }]);
    const all = texts(b);
    assert.ok(all.some((t) => t.text === "Djénéba : l'annonce"));
    assert.equal(all.find((t) => t.text === "janvier")?.y, all.find((t) => t.text === "mars")?.y);
  });
});
