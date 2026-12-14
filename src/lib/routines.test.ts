import assert from "node:assert/strict";
import { test } from "node:test";
import { deliveryLabel, isMemoryRun, isUpkeep, nextRunChip, nextRunLabel, runDayLabel, scheduleLabel, isRoutineRun, isRunOf, isSilentRun, routineOfSession, routinePlainText, routineRunText, runOutcome, readableTask, shownTask, cronFor, cronParts, RECURRENCES, recurrenceOf, isSilentOnly, withoutSilentMarker } from "./routines.ts";

const sp = (s: string) => s.replace(/\u00a0/g, " ");

const HINT = "[IMPORTANT: You are running as a scheduled cron job. DELIVERY: … [SILENT] … context for this run, not as a request to schedule another job.]\n\n";

test("a routine's run: Hermes's preamble is set apart from the routine's own text", () => {
  assert.equal(isRoutineRun(`${HINT}Fais le point trésorerie.`), true);
  assert.equal(routineRunText(`${HINT}Fais le point trésorerie.`), "Fais le point trésorerie.");
  const withSkill = `[IMPORTANT: The user has invoked the "x" skill…]\n\nskill body\n\n${HINT}Relance les impayés.`;
  assert.equal(isRoutineRun(withSkill), true);
  assert.equal(routineRunText(withSkill), "Relance les impayés.");
  assert.equal(isRoutineRun("Bonjour"), false);
});

test("[SILENT] answers, alone or on their own line, never mid-sentence", () => {
  assert.equal(isSilentRun("[SILENT]"), true);
  assert.equal(isSilentRun("  [silent] Rien de neuf"), true);
  assert.equal(isSilentRun("Rien de neuf aujourd’hui.\nNO_REPLY"), true);
  assert.equal(isSilentRun("Le mode [SILENT] est utile."), false);
  // A run that only says it found nothing counts as a silent pass, but its message is still shown.
  for (const nothing of ["Aucune nouvelle réunion terminée depuis mon dernier passage.", "Rien à signaler.", "Rien de neuf depuis 17 h 30.",
    "Pas de nouvelle réunion avec une trace. Tout est déjà traité.", "**Aucune réunion** à traiter pour l’instant.", "RAS", "Tout est déjà traité."]) {
    assert.equal(runOutcome(nothing), "silent", nothing);
    assert.equal(isSilentRun(nothing), false, nothing);
  }
  for (const real of ["Aucune réunion n’a de compte rendu, mais le comité de 15 h a trois actions : 1. relancer Awa…" + " Détail du point. ".repeat(12),
    "Compte rendu du comité de 15 h : trois actions à répartir.", "Rien de neuf côté prix, mais Hyper Lagune lance une promo : https://exemple.ci/promo",
    "Aucune réponse de Konan depuis lundi : je propose de le relancer demain à 9 h. Je le fais ? Le devis expire vendredi et Prosuma attend notre prix. Dernier point : la facture 112 reste impayée.",
    "Aucune réponse de Konan depuis lundi.", "Aucune nouvelle de Prosuma sur le devis.", "Pas de réunion demain : le comité est reporté à lundi.", "Pas de réunion demain : le comité est reporté à lundi, je préviens Awa ?",
    "Pas de réunion demain, le comité est reporté.", "Rien à signaler sauf la facture 112 impayée.", "Aucune réunion à traiter mais Awa attend le devis."]) {
    assert.equal(runOutcome(real), "sent", real.slice(0, 40));
  }
  assert.equal(isSilentRun(""), false);
  assert.equal(runOutcome("[SILENT]"), "silent");
  assert.equal(runOutcome("Voici le point."), "sent");
  assert.equal(runOutcome(null), "failed");
  assert.equal(runOutcome("[CRON_FAILURE]\nboom"), "failed");
});

test("a run's conversation names its routine", () => {
  assert.equal(routineOfSession({ id: "cron_abc_20261016_090000", title: "Point trésorerie · Oct 16 09:00" }), "Point trésorerie");
  assert.equal(routineOfSession({ id: "f".repeat(32), title: "Point trésorerie · Oct 06 09:00 #2", preview: HINT }), "Point trésorerie");
  assert.equal(routineOfSession({ id: "f".repeat(32), title: "Réunion · Oct 16 09:00", preview: "Prépare la réunion" }), null);
});

test("runs of one routine, by id or by title", () => {
  const routine = { id: "abc", hermesName: "Point  trésorerie" };
  assert.equal(isRunOf({ id: "cron_abc_20261016_090000" }, routine), true);
  assert.equal(isRunOf({ id: "1".repeat(32), title: "Point trésorerie · Oct 16 09:00", preview: HINT }, routine), true);
  assert.equal(isRunOf({ id: "1".repeat(32), title: "Point trésorerie · Oct 16 09:00", preview: "Bonjour" }, routine), false);
  assert.equal(isRunOf({ id: "cron_abcd_20261016_090000", title: "Autre · Oct 16 09:00" }, routine), false);
});

const run = (task: string) => `${HINT}${task}`;

test("routinePlainText keeps the plain words of the task, never a command, a path or a marker", () => {
  const text = run(
    "Tu es Koffi. Relis les appels de la journée et mets à jour ta mémoire.\nLance `python3 -I /home/node/.yelema/agregation.py lire koffi` puis lis /home/node/.hermes/profiles/koffi/carte-appel.json.\nSi rien de neuf, réponds [SILENT].\nNote ce que le client a décidé."
  );
  assert.equal(routinePlainText(text), "Relis les appels de la journée et mets à jour ta mémoire.");
  // Awa's memory routine (Leslie, 28/10): its first line, never the command of step 1.
  const memory = run("Routine de mémoire, silencieuse : personne n'attend de réponse.\n1. Lance python3 -I /home/node/.yelema/agregation.py lire awa. Il te montre ce qui s'est dit.");
  assert.equal(routinePlainText(memory), "Routine de mémoire, silencieuse : personne n'attend de réponse.");
});

test("routinePlainText is null when only technical lines are left", () => {
  assert.equal(routinePlainText(run("Lance `python3 /home/node/x.py`.\nRéponds [SILENT].")), null);
});

test("upkeep routines are told apart from the work", () => {
  const r = (name: string, task: string) => ({ name, task });
  assert.equal(isUpkeep(r("Mémoire : regrouper les conversations", "Routine de mémoire, silencieuse : personne n'attend de réponse.")), true);
  assert.equal(isUpkeep(r("Préparation du matin (Adjoua)", "Tu es Adjoua. Il est 7 h : prépare ta journée en silence.")), true);
  assert.equal(isUpkeep(r("Preparation Du Matin", "Note Yelema : les outils cités…")), true);
  assert.equal(isUpkeep(r("Mise en route", "Tu es Adjoua. Il est 7 h : prépare ta journée en silence.")), true);
  assert.equal(isUpkeep(r("Préparer demain (Adjoua)", "Tu es Adjoua. Il est 15 h : prépare les rendez-vous de demain.")), false);
  assert.equal(isUpkeep(r("Rangement du soir", "Tu es Fatima. Il est 19 h 30 : range ta journée sans écrire.")), true);
  assert.equal(isUpkeep(r("Révision de la mémoire", "Tu es Djénéba. C'est le 1er du mois : révise ta mémoire.")), true);
  assert.equal(isUpkeep(r("Revision Memoire", "Note Yelema : les outils cités…")), true);
  assert.equal(isUpkeep(r("Relecture De Moi", "Note Yelema : les outils cités…")), true);
  assert.equal(isUpkeep(r("Balayage des connexions", "Tu es Mamadou. Il est 7 h : balaie tes connexions.")), true);
  assert.equal(isUpkeep(r("Ce que j'ai repéré (Adjoua)", "Tu es Adjoua. C'est ton passage « Ce que j'ai repéré »…")), true);
  assert.equal(isUpkeep(r("Ce que j’ai repéré", "…")), true);
  assert.equal(isUpkeep(r("Origin7 - synchro inscriptions", "Synchronise les inscriptions du formulaire vers le Google Sheet.")), true);
  assert.equal(isUpkeep(r("Bilan du mois", "Tu es Djénéba. Regarde d'abord la date : si … réponds exactement `[SILENT]`.")), false);
  assert.equal(isUpkeep(r("Point de fin de journée", "Tu es Djénéba. Il est 17 h : rends ton point de fin de journée.")), false);
  assert.equal(isUpkeep(r("Novotel – demandes de devis vers le tableur", "Range les nouvelles demandes de devis dans le tableur et signale-les.")), false);
  assert.equal(isUpkeep(r("Tri Boite Mail", "Note Yelema : les outils cités…")), false);
});

test("a run titled with Hermes's own preamble is a routine run, named plainly", () => {
  const preamble = "[IMPORTANT: You are running as a scheduled cron job. DELIVERY: your final response is sent";
  assert.equal(routineOfSession({ id: "20261029_191500_ab", title: preamble, preview: "---\nname: memoire\n" }), "Routine");
  assert.equal(routineOfSession({ id: "s_1", title: "Relance des devis", preview: "Relance" }), null);
});

test("a memory routine's runs are never a conversation", () => {
  const preamble = "[IMPORTANT: You are running as a scheduled cron job.]\n\n";
  assert.equal(isMemoryRun({ id: "cron_a_1", title: "Mémoire : regrouper les conversations · Oct 29 19:18", preview: preamble }), true);
  assert.equal(isMemoryRun({ id: "x", title: null, preview: preamble + "Routine de mémoire, silencieuse : personne n'attend de réponse." }), true);
  assert.equal(isMemoryRun({ id: "cron_b_1", title: "Point du matin · Oct 29 08:00", preview: preamble + "Prépare le point du matin." }), false);
  assert.equal(isMemoryRun({ id: "s_1", title: "Mémoire de l'entreprise", preview: "Que sais-tu de nous ?" }), false);
});

test("schedules and the next run read as a French reader says them", () => {
  assert.equal(sp(scheduleLabel("30 7 * * 1")), "Chaque lundi à 7 h 30");
  assert.equal(sp(scheduleLabel("0 17 * * 1-5")), "Chaque jour ouvré à 17 h");
  assert.equal(sp(scheduleLabel("17 7-21 * * *")), "Toutes les heures de 7 h à 21 h");
  assert.equal(sp(scheduleLabel("0 */2 * * 1-5")), "Toutes les 2 heures, du lundi au vendredi");
  assert.equal(sp(scheduleLabel("45 8 2 1,4,7,10 *")), "Le 2 janvier, avril, juillet et octobre à 8 h 45");
  assert.equal(sp(scheduleLabel("0 9 1,15 * *")), "Les 1er et 15 du mois à 9 h");
  assert.equal(sp(scheduleLabel("0 9 1 1 *")), "Le 1er janvier à 9 h");
  assert.equal(sp(scheduleLabel("30 6 * 3,9 *")), "Chaque jour en mars et septembre à 6 h 30");
  assert.equal(sp(scheduleLabel("0 8 * * 2-4")), "Chaque semaine du mardi au jeudi à 8 h");
  assert.equal(sp(scheduleLabel("*/5 * * * *")), "Toutes les 5 minutes");
  // What still cannot be said in words keeps the raw schedule.
  assert.equal(sp(scheduleLabel("5-10 * * * *")), "Horaire : 5-10 * * * *");
  const fri = Date.UTC(2026, 9, 30, 20, 43);
  assert.equal(sp(nextRunLabel(Date.UTC(2026, 9, 30, 21, 17), fri)), "aujourd’hui à 21 h 17");
  assert.equal(sp(nextRunLabel(Date.UTC(2026, 9, 31, 8, 0), fri)), "demain à 8 h");
  assert.equal(sp(nextRunLabel(Date.UTC(2026, 10, 2, 17, 0), fri)), "lundi à 17 h");
  assert.equal(sp(nextRunLabel(Date.UTC(2026, 10, 12, 9, 0), fri)), "le 12 novembre à 9 h");
  assert.equal(sp(nextRunChip(Date.UTC(2026, 9, 31, 8, 0), fri)), "Prochaine : demain à 8 h");
  assert.equal(sp(nextRunChip(Date.UTC(2026, 9, 26, 8, 0), fri)), "Pas encore partie, prévue lundi dernier à 8 h");
});

test("a routine says when it last ran and where it arrives", () => {
  const fri = Date.UTC(2026, 9, 30, 20, 43);
  assert.equal(sp(runDayLabel(Date.UTC(2026, 9, 29, 8, 0), fri)), "hier à 8 h");
  assert.equal(sp(runDayLabel(Date.UTC(2026, 9, 27, 8, 0), fri)), "mardi dernier à 8 h");
  assert.deepEqual(deliveryLabel("telegram:-100123:45,local"), { text: "Reçue dans l’app et Telegram", ok: true });
  assert.deepEqual(deliveryLabel("local"), { text: "Reçue dans l’app", ok: true });
  assert.deepEqual(deliveryLabel("origin"), { text: "Reçue dans l’app", ok: false });
  assert.equal(deliveryLabel(null).ok, false);
});

test("every choice of the « Récurrent » list makes a schedule the instance accepts", () => {
  // The runtime gateway's check before it writes an expert's jobs.json (yelema-platform,
  // apps/runtime-gateway/src/routines.ts), and the app's own (routines/_body.ts).
  const GATEWAY = /^[0-9*,/ -]{9,100}$/;
  const APP = /^[\d*,\-/]+(\s+[\d*,\-/]+){4}$/;
  for (const r of RECURRENCES) {
    for (const time of ["00:00", "07:30", "09:05", "23:59"]) {
      const cron = cronFor({ dom: r.dom, dow: r.dow, time });
      assert.ok(GATEWAY.test(cron) && cron.split(" ").length === 5, `${r.label} ${time} → ${cron}`);
      assert.ok(APP.test(cron), cron);
      assert.deepEqual(cronParts(cron), { dom: r.dom, dow: r.dow, time });
      assert.equal(recurrenceOf(cronParts(cron)!), r.label);
    }
  }
});

test("toutes les N minutes en mots, jamais l’expression brute", () => {
  assert.equal(scheduleLabel("*/30 * * * *"), "Toutes les 30 minutes");
  // A step cron cannot keep evenly stays raw.
  for (const raw of ["*/0 * * * *", "*/45 * * * *", "*/90 * * * *"]) assert.equal(scheduleLabel(raw), `Horaire : ${raw}`);
  // Interval routines as the engine stores them.
  assert.equal(scheduleLabel("every 30m"), "Toutes les 30 minutes");
  assert.equal(scheduleLabel("30m"), "Toutes les 30 minutes");
  assert.equal(scheduleLabel("every 2h"), "Toutes les 2 heures");
  assert.equal(scheduleLabel("every 60m"), "Toutes les heures");
  assert.equal(scheduleLabel("1d"), "Tous les jours");
  assert.equal(scheduleLabel("every 0m"), "Horaire : every 0m");
  assert.match(scheduleLabel("*/15 8-18 * * 1-5"), /^Toutes les 15 minutes de 8\sh à 18\sh, du lundi au vendredi$/);
});

test("readableTask : la consigne en phrases, sans compétences ni code", () => {
  const t = `Tu es Djénéba. Lundi 7 h 30 : rends le point de la semaine, avec la ligne 📊 de ton tableau dans le même message. Charge la compétence \`routines-par-defaut\` (dans \`transverse-outils-et-suivi\` : \`skill_view("transverse-outils-et-suivi", "references/routines-par-defaut/SKILL.md")\`) et suis le gabarit de la section 5, mot pour mot dans sa forme. Ce que ton métier regarde est dans \`skill_view("transverse-outils-et-suivi", "references/routines-par-defaut/references/mon-metier.md")\`. Tu ne travailles que sur ce qui est écrit (journal, documents, mémoire, outils branchés) : aucun chiffre, aucune personne, aucune date qui ne vienne d'une trace. Rien ne part vers l'extérieur sans l'accord écrit de la personne servie. Applique \`relecture-anti-machine\` (dans \`transverse-ecriture\` : \`skill_view("transverse-ecriture", "references/relecture-anti-machine/SKILL.md")\`) avant d'envoyer.`;
  const r = readableTask(t);
  assert.doesNotMatch(r, /skill|`|compétence|Tu es/);
  assert.match(r, /^Lundi 7 h 30 : rends le point de la semaine/);
  assert.match(r, /\(journal, documents, mémoire, outils branchés\)/);
  assert.match(r, /Rien ne part vers l'extérieur sans l'accord écrit de la personne servie\.$/);
  assert.equal(readableTask("Chaque matin, relis mes mails."), "Chaque matin, relis mes mails.");
});

test("readableTask : une consigne écrite par le membre reste telle quelle", () => {
  const t = "Applique la remise négociée à Prosuma. Rappelle-moi (9 h) si la compétence `devis` manque.";
  assert.equal(readableTask(t), t);
});

test("shownTask : la consigne lisible, sinon le résumé", () => {
  assert.equal(shownTask({ task: "Tu es Djénéba. Relis mes mails.", summary: "x" }), "Relis mes mails.");
  assert.equal(shownTask({ task: "", summary: "Résumé" }), "Résumé");
});

test("a conversation hides a reply made only of the marker, keeps any text or file without it", () => {
  for (const only of ["[SILENT]", "  NO_REPLY  ", "[SILENT]\nNO_REPLY", "[no_reply]."]) assert.equal(isSilentOnly(only), true, only);
  const mail = "J’ai relancé Awa par mail, elle répond d’ici vendredi. [SILENT]";
  assert.equal(isSilentOnly(mail), false);
  assert.equal(withoutSilentMarker(mail), "J’ai relancé Awa par mail, elle répond d’ici vendredi.");
  assert.equal(withoutSilentMarker("[SILENT] Rien de neuf côté Prosuma.\nNO_REPLY"), "Rien de neuf côté Prosuma.");
  const file = "MEDIA:~/Livrables/devis-prosuma.pdf\n[SILENT]";
  assert.equal(isSilentOnly(file), false);
  assert.equal(withoutSilentMarker(file), "MEDIA:~/Livrables/devis-prosuma.pdf");
  assert.equal(isSilentOnly("https://docs.google.com/document/d/abc\nNO_REPLY"), false);
  assert.equal(withoutSilentMarker("Le mode [SILENT] est utile."), "Le mode [SILENT] est utile.");
  assert.equal(isSilentOnly(""), false);
});
