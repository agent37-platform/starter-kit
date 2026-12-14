import assert from "node:assert/strict";
import { test } from "node:test";

import { NO_MARKS, keepLocalProjects, parseMarks } from "./chat-marks.ts";
import { dayLabel, dig, factBody, factKey, firstSentence, inUpdates, isUpdates, passAnswer, projectNamed, setLater, splitAvis, updateFacts, updateSummary } from "./updates.ts";

const P = [
  { id: "p1", name: "Salon Agro Abidjan", color: "#E4765A", space: "i|fatima" },
  { id: "p2", name: "Tabaski", color: "#2E4EC4", space: "i|fatima" },
];

test("a proposal stays in Updates until it is taken up; a member's conversation never goes there", () => {
  const prop = { title: "Relance", routine: "Ce que j'ai repéré" };
  assert.equal(inUpdates(prop, "k", NO_MARKS), true);
  assert.equal(inUpdates({ title: "x", routine: null }, "k", NO_MARKS), false);
  assert.equal(inUpdates({ title: "x", routine: "r", background: true }, "k", NO_MARKS), false);
  assert.equal(inUpdates(prop, "k", dig(NO_MARKS, "k")), false);
  assert.equal(isUpdates("updates"), true);
  assert.equal(isUpdates("20261209_x"), false);
});

test("taking up a proposal files it in the project it names, never moving one already filed", () => {
  const m = dig(setLater(NO_MARKS, "k", true), "k", "p1");
  assert.deepEqual(m.dug, ["k"]);
  assert.deepEqual(m.later, []);
  assert.equal(m.inProject?.k, "p1");
  assert.equal(dig({ ...NO_MARKS, inProject: { k: "p2" } }, "k", "p1").inProject?.k, "p2");
  assert.equal(dig(NO_MARKS, "k", null).inProject, undefined);
});

test("the project a proposal names: title first, whole words, accents and case ignored", () => {
  assert.equal(projectNamed("Relance des exposants du salon agro abidjan", "", P)?.id, "p1");
  assert.equal(projectNamed("Ventes", "Une story par jour jusqu’à la TABASKI ?", P)?.id, "p2");
  assert.equal(projectNamed("Tabaskiste", "", P), null);
  assert.equal(projectNamed("Rien", "rien", P), null);
});

test("a card's text: past the greeting, without cards, tags, tables or headings", () => {
  const t = "Bonjour Aïcha,\n\n## Ce que j'ai repéré\n14 exposants n’ont pas confirmé leur **stand**.\n\n```yelema-choix\n{}\n```\n| a | b |\nJe prépare une relance ?";
  assert.equal(updateSummary(t), "14 exposants n’ont pas confirmé leur stand. Je prépare une relance ?");
  assert.ok(updateSummary("mot ".repeat(200), 50).endsWith("…"));
  assert.ok(updateSummary("mot ".repeat(200), 50).length <= 50);
});

test("dug and later survive the back office until it keeps them", () => {
  const local = parseMarks(JSON.stringify({ pinned: [], archived: [], dug: ["a"], later: ["b"] }));
  assert.deepEqual(local.dug, ["a"]);
  const kept = keepLocalProjects(parseMarks(JSON.stringify({ pinned: [], archived: [] })), local);
  assert.deepEqual(kept.dug, ["a"]);
  assert.deepEqual(kept.later, ["b"]);
});

test("day headings", () => {
  const now = new Date(2026, 11, 9, 12).getTime();
  assert.equal(dayLabel(new Date(2026, 11, 9, 8).getTime(), now), "Aujourd’hui");
  assert.equal(dayLabel(new Date(2026, 11, 8, 18).getTime(), now), "Hier");
  assert.match(dayLabel(new Date(2026, 11, 5, 9).getTime(), now), /^Samedi 5 décembre$/);
});

test("a pass with several facts gives one card per fact (Leslie, 10/12)", () => {
  const t = "**La TVA de novembre est due le 15 décembre**, dans 5 jours.\nMon avis : je demanderais les pièces.\n\n---\n\nVous aviez prévu d'envoyer le compte rendu à M. Koné aujourd'hui. Je ne trouve ni envoi ni brouillon.\n\n---\n\n**Salon agro** : inscriptions jusqu'au 18 décembre.";
  const f = updateFacts(t);
  assert.equal(f.length, 3);
  assert.equal(f[0].title, "La TVA de novembre est due le 15 décembre, dans 5 jours.");
  assert.equal(f[1].title, "Vous aviez prévu d'envoyer le compte rendu à M. Koné aujourd'hui.");
  assert.equal(f[2].title, "Salon agro : inscriptions jusqu'au 18 décembre.");
  assert.ok(f[1].text.startsWith("Vous aviez prévu"));
  assert.equal(factKey("i|p|s1", 2), "i|p|s1#2");
});

test("a single fact, or a rule inside a code block, stays one card", () => {
  assert.deepEqual(updateFacts("Un seul fait, sans séparateur."), [{ title: "", text: "Un seul fait, sans séparateur." }]);
  assert.equal(updateFacts("Fait.\n```\n---\n```\nSuite.").length, 1);
  assert.equal(updateFacts("Fait un.\n---\n\n---\n").length, 1);
});

test("a fact's card text drops its title and starts on a capital", () => {
  assert.equal(factBody("**La TVA est due le 15 décembre**, dans 5 jours.", "La TVA est due le 15 décembre"), "Dans 5 jours.");
  assert.equal(factBody("**Vous aviez prévu l’envoi** : je ne trouve rien.", "Vous aviez prévu l’envoi"), "Je ne trouve rien.");
  assert.equal(factBody("Un fait. La suite.", "Un fait."), "La suite.");
});

test("a fact's icon stays in its title, never in its text", () => {
  const f = updateFacts("⏰ **La TVA est due le 15 décembre**, dans 5 jours.\n---\n💡 **Salon agro** : inscriptions ouvertes.");
  assert.equal(f[0].title, "⏰ La TVA est due le 15 décembre, dans 5 jours.");
  assert.equal(f[1].title, "💡 Salon agro : inscriptions ouvertes.");
  assert.equal(factBody(f[0].text, f[0].title), "");
});

test("a deliverable link leaves the card's text, its card shows it", () => {
  assert.equal(factBody("**Fait**. Le compte rendu est prêt : [Compte rendu](~/Livrables/Fatima/cr.pdf)\nMon avis : envoyez.", "Fait"), "Le compte rendu est prêt. Mon avis : envoyez.");
});

test("a fact's title is its sentence, never a bold fragment or a heading", () => {
  const f = updateFacts("⏰ La TVA de novembre est due le **15 décembre**. Il manque deux factures.\n---\n**Mise à jour :** le devis Prosuma est signé. Je prépare la facture.");
  assert.equal(f[0].title, "⏰ La TVA de novembre est due le 15 décembre.");
  assert.equal(factBody(f[0].text, f[0].title), "Il manque deux factures.");
  assert.equal(f[1].title, "Le devis Prosuma est signé.");
  assert.equal(factBody(f[1].text, f[1].title), "Je prépare la facture.");
});

test("a sentence ends at « 10 h. », not at « Dr. », « M. » or a choice letter", () => {
  assert.equal(firstSentence("Le comité commence à 10 h. Préparez le budget."), "Le comité commence à 10 h.");
  assert.equal(firstSentence("Rendez-vous avec le Dr. Koné jeudi. Il attend les analyses."), "Rendez-vous avec le Dr. Koné jeudi.");
  assert.equal(firstSentence("Mme. Diallo a répondu. La suite."), "Mme. Diallo a répondu.");
  assert.equal(firstSentence("Trois choix : A. Stand complet B. Demi-stand. Lequel ?"), "Trois choix : A. Stand complet B. Demi-stand.");
  const f = updateFacts("Le salon ouvre le 18 décembre, trois options :\nA. Stand complet\nB. Demi-stand\nC. Ne pas y aller\n---\nAutre fait ici.");
  assert.equal(f[0].title, "Le salon ouvre le 18 décembre, trois options");
});

test("« Mon avis » is never in the title and always in its box", () => {
  const f = updateFacts("Le devis Prosuma expire vendredi\nMon avis : je relancerais demain.\n---\nAutre fait ici.");
  assert.equal(f[0].title, "Le devis Prosuma expire vendredi");
  const body = factBody(f[0].text, f[0].title);
  assert.deepEqual(splitAvis(body), { fact: "", avis: "je relancerais demain." });
  assert.deepEqual(splitAvis("Il manque deux factures. Mon avis : relancez."), { fact: "Il manque deux factures.", avis: "relancez." });
});

test("a second deliverable inside a sentence keeps its name, the sentence still reads", () => {
  const t = "**Fait**. Le compte rendu est prêt : [CR](~/Livrables/F/cr.pdf) et le devis aussi : [Devis](~/Livrables/F/devis.pdf)\nMon avis : envoyez.";
  assert.equal(factBody(t, "Fait"), "Le compte rendu est prêt : CR et le devis aussi. Mon avis : envoyez.");
});

test("a pass is read from its first answer, a later « Oui, vas-y » turn leaves it unchanged", () => {
  const h = [
    { role: "user", content: "[IMPORTANT: cron] Fais le point." },
    { role: "assistant", content: "Je regarde." },
    { role: "assistant", content: "Fait un.\n---\nFait deux." },
    { role: "user", content: "Oui, vas-y pour : « Fait un. »" },
    { role: "assistant", content: "C'est fait." },
  ];
  assert.equal(passAnswer(h), "Fait un.\n---\nFait deux.");
  assert.equal(passAnswer([]), "");
});
