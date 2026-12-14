import { test } from "node:test";
import assert from "node:assert/strict";
import { isProposal, proposalBody, proposalLabel, proposalLine, proposalTitle } from "./proposals.ts";

test("a delivered routine run is a proposal, a background task is not", () => {
  assert.equal(isProposal({ title: "x", routine: "Ce que j'ai repéré" }), true);
  assert.equal(isProposal({ title: "x", routine: "Tâche de fond", background: true }), false);
  assert.equal(isProposal({ title: "Budget 2027" }), false);
});

test("the rail names a proposal by its subject once the engine titled it, else by its routine", () => {
  assert.equal(proposalLabel({ title: "4 factures à relancer", routine: "Ce que j'ai repéré" }), "4 factures à relancer");
  assert.equal(proposalLabel({ title: "Ce que j'ai repéré · Dec 5 09:30", routine: "Ce que j'ai repéré" }), "Ce que j'ai repéré");
  assert.equal(proposalLabel({ title: "[IMPORTANT: You are running as a scheduled cron job", routine: "Veille" }), "Veille");
  assert.equal(proposalLabel({ title: null, routine: "" }), "Routine");
});

test("the notification line skips the greeting, tables and rules, and keeps the first sentence", () => {
  const text = "Bonjour Nathalie.\n\n**4 factures dépassent 60 jours, pour 18,6 M FCFA.** Les deux premières font 70 %.\n\n| Client | Montant |\n|---|---|";
  assert.equal(proposalLine(text), "4 factures dépassent 60 jours, pour 18,6 M FCFA.");
  assert.equal(proposalLine("Bonjour Awa, 3 clients n'ont rien commandé depuis deux mois"), "3 clients n'ont rien commandé depuis deux mois");
  assert.equal(proposalLine("📒 **Factures échues**\n---\nreste"), "📒 Factures échues");
  assert.equal(proposalLine("- [Ouvrir l'avis](https://x.ci) publié ce matin."), "Ouvrir l'avis publié ce matin.");
  assert.equal(proposalLine(""), "");
  assert.ok(proposalLine("mot ".repeat(80)).length <= 120);
});

test("the title says who proposes", () => {
  assert.equal(proposalTitle("Mamadou"), "Mamadou vous propose");
  assert.equal(proposalTitle("Mamadou", "4 factures à relancer"), "4 factures à relancer");
  assert.equal(proposalBody("Mamadou", "4 factures dépassent 60 jours.", "4 factures à relancer"), "Mamadou : 4 factures dépassent 60 jours.");
  assert.equal(proposalBody("Mamadou", "4 factures dépassent 60 jours."), "4 factures dépassent 60 jours.");
});
