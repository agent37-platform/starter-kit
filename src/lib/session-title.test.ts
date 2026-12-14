import { test } from "node:test";
import assert from "node:assert/strict";
import { commandText, sessionTitle, subjectOf } from "./session-title.ts";

test("a conversation opened by a command is named in French", () => {
  assert.equal(sessionTitle("Run tableau command #4", "/tableau"), "Tableau de bord");
  assert.equal(sessionTitle("Run tableau command", null), "Tableau de bord");
  assert.equal(sessionTitle(null, "/tableau"), "Tableau de bord");
  assert.equal(sessionTitle("/tableau #3", "Tableau de bord"), "Tableau de bord");
  assert.equal(sessionTitle("/onboarding", null), "Bien démarrer");
  assert.equal(sessionTitle("Run rapport command #2", null), null);
});

test("any other conversation keeps its title, else its first words", () => {
  assert.equal(sessionTitle("Relance des devis", "Relance"), "Relance des devis");
  assert.equal(sessionTitle("  ", "Bonjour Fatima"), "Bonjour Fatima");
  assert.equal(sessionTitle(null, null), null);
});

test("a bare command sent for the member reads as its button", () => {
  assert.equal(commandText("/onboarding"), "Bien démarrer");
  assert.equal(commandText(" /configuration "), "Ses outils");
  assert.equal(commandText("/memoire", "elle"), "Ce qu’elle sait");
  assert.equal(commandText("/memoire", "il"), "Ce qu’il sait");
  assert.equal(commandText("/memoire"), "Sa mémoire");
  assert.equal(commandText("/inconnue"), "/inconnue");
  assert.equal(commandText("/onboarding complet"), "/onboarding complet");
  assert.equal(sessionTitle("Run onboarding command #2", null), "Bien démarrer");
});

test("a command's conversation named in English by Hermes reads in French; a rename stays (07/12)", () => {
  assert.equal(sessionTitle("Onboarding setup", "/onboarding"), "Bien démarrer");
  assert.equal(sessionTitle("Configuration setup", "/configuration"), "Ses outils");
  assert.equal(sessionTitle("Memoire command help", "/memoire"), "Sa mémoire");
  assert.equal(sessionTitle("Mon point du lundi", "/onboarding"), "Mon point du lundi");
});

test("a title that says nothing (« Bot Chat ») gives way to the subject of the message", () => {
  const veille = "Veille des appels d'offres du 9/12 : aucun nouvel avis dans la gamme SACRI. Une seule décision est à prendre.";
  assert.equal(sessionTitle("Bot Chat", veille), "Veille des appels d'offres du 9/12");
  assert.equal(sessionTitle("New chat", "**Point du matin**\nTrois rendez-vous aujourd'hui."), "Point du matin");
  assert.equal(sessionTitle("Telegram Chat", null), null);
  assert.equal(sessionTitle("Chat avec Awa", "x"), "Chat avec Awa");
  assert.equal(sessionTitle("Bot Chat", "Bonjour"), "Bonjour");
  assert.equal(subjectOf("Les relances des clients du mois de décembre qui n'ont pas encore payé leurs factures"), "Les relances des clients du mois de décembre qui n'ont pas…");
  assert.equal(sessionTitle("Bot Chat", "Rendez-vous avec M. Konan demain. Il confirme."), "Rendez-vous avec M. Konan demain");
  assert.equal(sessionTitle("Bot Chat", "Le Dr. Koné a rappelé"), "Le Dr. Koné a rappelé");
  // A command is never the title: its French name, else the words after it.
  assert.equal(sessionTitle("Bot Chat", "/tableau"), "Tableau de bord");
  assert.equal(sessionTitle("New chat", "/brief Prosuma"), "Prosuma");
  assert.equal(sessionTitle("Bot Chat", "/brief"), null);
});

test("jamais « Commande x » ; un passage de routine à son nom, en français", () => {
  assert.equal(sessionTitle("Run devis command #1", "/devis pour Pharmacie du Plateau"), "Préparer un devis");
  assert.equal(sessionTitle("/messages-de-routine", "/messages-de-routine [IMPORTANT: You are running as a sch"), null);
  assert.equal(sessionTitle("Échéances à 7 jours (Djénéba) · Dec 11 08:01", null), "Échéances à 7 jours, 11 déc. 8 h 01");
  assert.equal(sessionTitle("Nouveaux e-mails nova@ (NOVA) · Dec 11 07:00", null), "Nouveaux e-mails nova@ (NOVA), 11 déc. 7 h");
});
