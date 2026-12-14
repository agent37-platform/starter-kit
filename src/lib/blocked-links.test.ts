import assert from "node:assert/strict";
import { test } from "node:test";
import { unblockLinks } from "./blocked-links.ts";

const drive = (p: string) => `/api/f?path=${encodeURIComponent(p)}`;

test("un lien que Streamdown bloquerait garde son texte, jamais « [blocked] »", () => {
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

test("le code reste tel quel, en bloc comme en ligne", () => {
  const drive = () => "/fichier";
  const block = "Voici :\n```md\n[guide](docs/guide.md)\n```\nfin";
  assert.equal(unblockLinks(block, drive), block);
  assert.equal(unblockLinks("Écrivez `[x](sandbox:/a.pdf)` tel quel", drive), "Écrivez `[x](sandbox:/a.pdf)` tel quel");
  assert.equal(unblockLinks("Hors code [x](sandbox:/b.pdf)", () => null), "Hors code x");
});

test("une adresse avec parenthèses est retirée entière ; un dossier Livrables hors du drive n'en est pas un", () => {
  assert.equal(unblockLinks("[x](javascript:alert(1)) ok", () => "/f"), "x ok");
  assert.equal(unblockLinks("[x](/tmp/Livrables/x.pdf)", () => "/f"), "x");
  assert.equal(unblockLinks("[x](/home/node/Livrables/x.pdf)", (p) => p), "[x](~/Livrables/x.pdf)");
});
