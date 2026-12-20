import assert from "node:assert/strict";
import { test } from "node:test";
import { kanbanNotice } from "./kanban-notice.ts";

const wake = (status: string) =>
  `[kanban] Task t_dd342ee5 ${status}.\nTitle: Rédiger un modèle de contrat\nAssignee: @ibrahim\nBoard: default\n\nCheck the result or decide the next step.\nResult: Modèle rédigé.`;

test("a wake turn reads as a status line: who, what, which task", () => {
  assert.deepEqual(kanbanNotice(wake("completed")), { taskId: "t_dd342ee5", title: "Rédiger un modèle de contrat", who: "Ibrahim", verb: "a terminé", state: "done", result: "Modèle rédigé.", assignee: "ibrahim" });
  assert.equal(kanbanNotice(wake("blocked; needs attention"))?.state, "blocked");
  assert.equal(kanbanNotice(wake("blocked; needs attention"))?.verb, "est bloqué sur");
  assert.equal(kanbanNotice(wake("gave up (retries exhausted)"))?.verb, "n’a pas pu terminer");
  assert.equal(kanbanNotice(wake("crashed (worker exited); dispatcher will retry"))?.verb, "a été interrompu sur (nouvel essai en cours)");
  assert.equal(kanbanNotice(wake("status changed"))?.verb, "a fait avancer");
});

test("anything else stays the user's message", () => {
  assert.equal(kanbanNotice("Où en est le contrat confié à Ibrahim ?"), null);
  assert.equal(kanbanNotice("[kanban] parle-moi du tableau"), null);
});

test("the dispatcher's opening turn of a task is recognised, a member's sentence is not", async () => {
  const { kanbanWork } = await import("./kanban-notice.ts");
  assert.equal(kanbanWork("work kanban task t_f98bdda9"), "t_f98bdda9");
  assert.equal(kanbanWork("Work kanban task t_ab12\nTitle: x"), "t_ab12");
  assert.equal(kanbanWork("peux-tu travailler la tâche kanban ?"), null);
});

const SHEET = [
  "# Kanban task t_9f3a21bc: Préparer la signature électronique du contrat",
  "",
  "Assignee: sacri__alma",
  "Status:   running",
  "Workspace: scratch @ /home/node/.hermes/kanban/workspaces/t_9f3a21bc",
  "",
  "## Body",
  "Envoyer le contrat SACRI en signature à la DG avant vendredi.",
  "",
  "## Comment thread",
  "- @dg: urgent",
].join("\n");

test("a pasted task sheet becomes a task: who, what, where it stands", async () => {
  const { kanbanTask } = await import("./kanban-notice.ts");
  assert.deepEqual(kanbanTask(SHEET), {
    taskId: "t_9f3a21bc",
    title: "Préparer la signature électronique du contrat",
    who: "Alma",
    state: "running",
    detail: "Envoyer le contrat SACRI en signature à la DG avant vendredi.",
    assignee: "sacri__alma",
  });
  assert.equal(kanbanTask("On parle du tableau kanban ?"), null);
});

test("the sheet leaves the reply, the expert's own words stay", async () => {
  const { withoutTaskSheet } = await import("./kanban-notice.ts");
  assert.equal(withoutTaskSheet(`C'est lancé.\n\n${SHEET}`), "C'est lancé.");
  assert.equal(withoutTaskSheet(`${SHEET.split("\n").slice(0, 5).join("\n")}\n\nJe vous préviens dès que c'est signé.`), "Je vous préviens dès que c'est signé.");
  assert.equal(withoutTaskSheet("Rien à retirer."), "Rien à retirer.");
});

test("after ## Body, what the expert writes once the sheet ends stays (Sélim, revue #247)", async () => {
  const { withoutTaskSheet, kanbanTask } = await import("./kanban-notice.ts");
  const after = `${SHEET}\n\nJe vous préviens dès que c'est signé.\n\nEt je relance la DG jeudi.`;
  assert.equal(withoutTaskSheet(after), "Je vous préviens dès que c'est signé.\n\nEt je relance la DG jeudi.");
  const onlyBody = `${SHEET.split("\n").slice(0, 8).join("\n")}\n\nC'est parti.`;
  assert.equal(withoutTaskSheet(onlyBody), "C'est parti.");
  assert.equal(kanbanTask(after)?.detail, "Envoyer le contrat SACRI en signature à la DG avant vendredi.");
});

test("kanbanTaskOpening: only a sheet that opens the text, never one mentioned further down", async () => {
  const { kanbanTaskOpening } = await import("./kanban-notice.ts");
  assert.deepEqual(kanbanTaskOpening("# Kanban task t_42b5741e: Accès au Drive BYD CI\n\nAssignee: koffi"), { taskId: "t_42b5741e", title: "Accès au Drive BYD CI" });
  assert.deepEqual(kanbanTaskOpening("\n  # Kanban task t_ab12: \nStatus: ready"), { taskId: "t_ab12", title: "Tâche" });
  assert.equal(kanbanTaskOpening("Regarde la fiche # Kanban task t_42b5741e: Accès au Drive"), null);
  assert.equal(kanbanTaskOpening("Bonjour Koffi,\n# Kanban task t_42b5741e: Accès au Drive\nAssignee: koffi"), null);
  assert.equal(kanbanTaskOpening("> # Kanban task t_42b5741e: Accès au Drive"), null);
  assert.equal(kanbanTaskOpening("# Kanban task: sans identifiant"), null);
  assert.equal(kanbanTaskOpening("On parle du tableau kanban ?"), null);
});

test("a brief in several paragraphs, then « Recent work by », is all sheet", async () => {
  const { withoutTaskSheet, kanbanTask } = await import("./kanban-notice.ts");
  const sheet = [
    "# Kanban task t_a8473c48: Travel Blue : nouveau site internet",
    "",
    "Assignee: koffi",
    "Status:   running",
    "",
    "## Body",
    "Contexte : démo pour Travel Blue, agence de voyage d'affaires.",
    "Charte : marine #1d3a56, police Inter.",
    "",
    "À produire : un site multipage en ligne.",
    "",
    "Contrôle obligatoire : code 200 sur chaque page.",
    "",
    "## Recent work by @koffi",
    "- t_50e6b8ed — Grace Mobility : showroom 3D (2026-12-08 13:42, 6h ago): en ligne et vérifié.",
    "- t_bdc1d165 — PFO Africa : refonte premium (2026-12-07 22:15, 22h ago): en ligne.",
  ].join("\n");
  assert.equal(withoutTaskSheet(`C'est lancé.\n\n${sheet}`), "C'est lancé.");
  assert.equal(withoutTaskSheet(`${sheet}\n\nJe m'y mets.`), "Je m'y mets.");
  assert.equal(kanbanTask(sheet)?.who, "Koffi");
  // What the Expert writes between two sheets, or under a section the sheet already had, stays.
  const other = sheet.replace("t_a8473c48", "t_b0000001");
  assert.equal(withoutTaskSheet(`${sheet}\n\nJe m'y mets.\n\n${other}`).includes("Je m'y mets."), true);
  const short = ["# Kanban task t_c0000002: Devis", "", "## Body", "Le devis Hyper Lagune.", ""].join("\n");
  assert.equal(withoutTaskSheet(`${short}\nJe m'y mets, voici mon plan.\n\n## Body\nRésumé du plan.`), "Je m'y mets, voici mon plan.\n\n## Body\nRésumé du plan.");
});

test("the board's state names give the card's state; an unknown one gives none", async () => {
  const { taskStateOf } = await import("./kanban-notice.ts");
  assert.equal(taskStateOf("done"), "done");
  assert.equal(taskStateOf("archived"), "done");
  assert.equal(taskStateOf("Blocked"), "blocked");
  assert.equal(taskStateOf("ready"), "todo");
  assert.equal(taskStateOf("running"), "running");
  assert.equal(taskStateOf("perdu"), null);
  assert.equal(taskStateOf(null), null);
});

test("a task names its assignee's profile, to read its live state", async () => {
  const { kanbanTask, kanbanNotice } = await import("./kanban-notice.ts");
  assert.equal(kanbanTask("# Kanban task t_1: X\nAssignee: (unassigned)\nStatus: todo")?.assignee, null);
  assert.equal(kanbanNotice("[kanban] Task t_2 completed.\nTitle: Y\nAssignee: @sacri__djeneba")?.assignee, "sacri__djeneba");
});
