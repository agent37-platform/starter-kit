import { test } from "node:test";
import assert from "node:assert/strict";
import { boldRuns, mailPreview } from "./mail-preview.ts";

test("an e-mail approval reads as an e-mail; anything else does not", () => {
  const p = mailPreview(
    "Envoyer un e-mail depuis la boîte de votre expert à rambert@ringcp.com, nc@ringcp.com\nCc : aude@mstudio.vc\nObjet : Re: Yelema x Ring\nPièces jointes : pipe.pdf, executif.pdf\nÀ vérifier : Soraya Abj, rapprochée par déduction\n\nHello Rambert,\n\nComme discuté…"
  );
  assert.deepEqual(p?.to, ["rambert@ringcp.com", "nc@ringcp.com"]);
  assert.deepEqual(p?.cc, ["aude@mstudio.vc"]);
  assert.equal(p?.subject, "Re: Yelema x Ring");
  assert.deepEqual(p?.attachments, ["pipe.pdf", "executif.pdf"]);
  assert.equal(p?.doubts, "Soraya Abj, rapprochée par déduction");
  assert.equal(p?.body, "Hello Rambert,\n\nComme discuté…");
  const bare = mailPreview("Envoyer un e-mail depuis la boîte de votre expert à a@b.ci");
  assert.deepEqual(bare?.to, ["a@b.ci"]);
  assert.equal(bare?.subject, null);
  assert.equal(mailPreview("Supprimer 3 e-mails"), null);
});

test("the engine's HTML copy of the e-mail (image I138) is kept, any other path is not", () => {
  const card = (p: string) => mailPreview(`Envoyer un message avec Gmail : a@b.ci\nObjet : Briefing\nAperçu : ${p}\n\nBonjour`);
  assert.equal(card("~/Livrables/.apercus/0123456789abcdef0123.html")?.html, "~/Livrables/.apercus/0123456789abcdef0123.html");
  assert.equal(card("~/Livrables/.apercus/0123456789abcdef0123.html")?.body, "Bonjour");
  assert.equal(card("~/.hermes/config.yaml")?.html, null);
  assert.equal(card("~/Livrables/.apercus/../secret.html")?.html, null);
});

test("the body keeps its bold, bullets and paragraphs (30/11)", () => {
  const p = mailPreview("Envoyer un message avec Gmail : a@b.ci\nObjet : Poste\n\nBonjour,\n\n**Déjà fait**\n\n• **Fiche** validée ;\n• Annonce publiée");
  assert.equal(p?.body, "Bonjour,\n\n**Déjà fait**\n\n• **Fiche** validée ;\n• Annonce publiée");
  assert.deepEqual(boldRuns("• **Fiche** validée"), [{ text: "• ", bold: false }, { text: "Fiche", bold: true }, { text: " validée", bold: false }]);
  assert.deepEqual(boldRuns("2 * 3 ** pas gras"), [{ text: "2 * 3 ** pas gras", bold: false }]);
});

test("Cc and Cci each on their own row, old first-line copies too (Leslie, 07/12)", () => {
  const p = mailPreview("Envoyer un message avec Gmail : k@x.ci\nCc : l@x.ci\nCci : a@x.ci, b@x.ci\nObjet : R\n\nTexte");
  assert.deepEqual([p?.to, p?.cc, p?.bcc], [["k@x.ci"], ["l@x.ci"], ["a@x.ci", "b@x.ci"]]);
  const old = mailPreview("Envoyer un e-mail depuis la boîte de votre expert à k@x.ci, en copie cachée : b@x.ci\nObjet : R");
  assert.deepEqual([old?.to, old?.cc, old?.bcc], [["k@x.ci"], [], ["b@x.ci"]]);
  const both = mailPreview("Envoyer un message avec Outlook : k@x.ci, en copie : c@x.ci, en copie cachée : b@x.ci");
  assert.deepEqual([both?.to, both?.cc, both?.bcc], [["k@x.ci"], ["c@x.ci"], ["b@x.ci"]]);
});
