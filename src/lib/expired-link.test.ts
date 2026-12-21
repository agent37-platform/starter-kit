import assert from "node:assert/strict";
import { test } from "node:test";
import { expiredLinkPage, expiredLinkTarget } from "./expired-link.ts";

test("lien expiré : un membre connecté reçoit le fichier par la route de l'app", () => {
  assert.equal(expiredLinkTarget("ag 1", "Livrables/Adjoua/Fiche de poste.pdf"), "/api/agents/ag%201/files/content?path=%7E%2FLivrables%2FAdjoua%2FFiche+de+poste.pdf&disposition=inline");
});

test("lien expiré : une vraie page en français, accents déclarés, rien d'injectable", () => {
  const page = expiredLinkPage('Fiche "<b>".pdf', "/experts/a/files?dossier=x&y=1");
  assert.match(page, /<meta charset="utf-8">/);
  assert.match(page, /Ce lien a expiré/);
  assert.match(page, /« Fiche &quot;&lt;b&gt;&quot;\.pdf »/);
  assert.match(page, /href="\/experts\/a\/files\?dossier=x&amp;y=1">Ouvrir dans Yelema</);
  assert.match(expiredLinkPage("", "/"), /Ouvrez ce fichier depuis Yelema/);
});
