import assert from "node:assert/strict";
import { test } from "node:test";
import { unblockLinks } from "./blocked-links.ts";

const drive = (p: string) => `/api/f?path=${encodeURIComponent(p)}`;

test("un lien que Streamdown bloquerait garde son texte, jamais « [blocked] » (Leslie, 12/12)", () => {
  assert.equal(unblockLinks("**[Ouvrir la charte (PDF)](/tmp/charte.pdf)**", drive), "**Ouvrir la charte (PDF)**");
  assert.equal(unblockLinks("[Ouvrir la charte (PDF)](tmp/charte.pdf)", drive), "Ouvrir la charte (PDF)");
  assert.equal(unblockLinks("[charte](sandbox:/mnt/data/charte.pdf)", drive), "charte");
});

test("un chemin dans Livrables, même écrit autrement, devient un lien vers le fichier", () => {
  assert.equal(unblockLinks("[Charte](Livrables/Djeneba/Charte%20Ring.pdf)", drive), `[Charte](${drive("~/Livrables/Djeneba/Charte Ring.pdf")})`);
  assert.equal(unblockLinks("[Charte](file:///home/node/Livrables/a.pdf)", drive), `[Charte](${drive("~/Livrables/a.pdf")})`);
});

test("les liens ouverts restent tels quels", () => {
  for (const s of ["[site](https://ring.africa)", "[mail](mailto:a@b.ci)", "[ici](/livrables)", "[x](#haut)", "![logo](logo.png)"]) assert.equal(unblockLinks(s, drive), s);
});
