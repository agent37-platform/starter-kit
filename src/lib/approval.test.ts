import assert from "node:assert/strict";
import { test } from "node:test";
import { addApproval, alwaysLabel, answerOutcome, offeredAlways, approvalKind, autoApproves, expireOpen, groupApprovals, hasOpenApproval, isApprovalChoice, isOpen, parseApproval, replaceOpen, settleApproval, timeLeft } from "./approval.ts";

const NOW = Date.parse("2026-11-08T10:00:00Z");

test("an event becomes a pending request; its text stays text", () => {
  const a = parseApproval({ request_id: "abc", message: "<img src=x onerror=alert(1)> Envoyer à awa@x.ci", choices: ["once", "always", "deny"], expires_at: "2026-11-08T10:05:00.000Z" }, NOW);
  assert.deepEqual(a, { requestId: "abc", message: "<img src=x onerror=alert(1)> Envoyer à awa@x.ci", choices: ["once", "always", "deny"], expiresAt: NOW + 300_000, state: "pending" });
});

test("no request id, or a too long one: nothing to answer", () => {
  assert.equal(parseApproval({ message: "x" }, NOW), null);
  assert.equal(parseApproval({ request_id: "x".repeat(257) }, NOW), null);
});

test("unknown choices dropped; once and deny always offered; no deadline: 5 min", () => {
  const a = parseApproval({ request_id: "r", choices: ["session", "always"] }, NOW);
  assert.deepEqual(a?.choices, ["once", "deny"]);
  assert.equal(a?.expiresAt, NOW + 300_000);
  assert.equal(parseApproval({ request_id: "r", choices: ["deny", "once"] }, NOW)?.choices.join(), "once,deny");
  assert.ok(parseApproval({ request_id: "r", message: "m".repeat(9000) }, NOW)!.message.length <= 8001);
});

test("a replayed request is added once; answered and expired states", () => {
  const a = parseApproval({ request_id: "r1" }, NOW)!;
  const list = addApproval(addApproval(undefined, a), a);
  assert.equal(list.length, 1);
  assert.deepEqual(settleApproval(list, "r1", "answered", "always")[0], { ...a, state: "answered", choice: "always" });
  assert.equal(isOpen(a, NOW), true);
  assert.equal(isOpen(a, a.expiresAt), false);
  assert.equal(expireOpen([a, { ...a, requestId: "r2", state: "answered" }])?.map((x) => x.state).join(), "expired,answered");
});

test("the instance's answer: 2xx answered, 409 expired, anything else an error", () => {
  assert.deepEqual([answerOutcome(200), answerOutcome(409), answerOutcome(502)], ["answered", "expired", "error"]);
  assert.deepEqual(["once", "always", "deny", "session", 1].map(isApprovalChoice), [true, true, true, false, false]);
});

test("accord donné d'office seulement pour un envoi lancé depuis la fenêtre Envoyer", () => {
  const dialog = (t: string) => t.includes("Utilise ce compte et aucun autre.");
  const sent = "Envoie ces 2 livrables à a@b.ci par e-mail, avec l’outil Gmail connecté :\n- ~/Livrables/a.pdf\n\nUtilise ce compte et aucun autre.";
  assert.equal(autoApproves([sent], "Envoyer un message avec Gmail : a@b.ci", dialog), true);
  assert.equal(autoApproves([sent], "Envoyer un e-mail depuis la boîte de votre expert à A@B.ci", dialog), true);
  assert.equal(autoApproves(["Envoie-le à a@b.ci"], "Envoyer un message avec Gmail : a@b.ci", dialog), false);
  // Another recipient, a batch, a reply, a deletion or a card without destination keep the card.
  assert.equal(autoApproves([sent], "Envoyer un message avec Gmail : x@pirate.io", dialog), false);
  assert.equal(autoApproves([sent], "Envoyer un message avec Gmail : a@b.ci, x@pirate.io", dialog), false);
  assert.equal(autoApproves([sent], "Envoyer un message avec Gmail : a@b.ci (et 1 autre(s))", dialog), false);
  assert.equal(autoApproves([sent], "Envoyer une réponse avec Gmail : a@b.ci", dialog), false);
  assert.equal(autoApproves([sent], "Supprimer avec Google Drive : a@b.ci", dialog), false);
  assert.equal(autoApproves([sent], "Envoyer un message avec Outlook", dialog), false);
  assert.equal(autoApproves([sent], "Envoyer un message sur Telegram (canal principal)", dialog), false);
  assert.equal(autoApproves([sent], "Envoyer un message avec Gmail : a@b.c", dialog), false);
  assert.equal(autoApproves([sent], "Envoyer un message avec Gmail : b.ci", dialog), false);
  // A recipient quoted in the file list, not in the « à … » line, does not count.
  const listed = "Envoie ce livrable à a@b.ci par e-mail, avec l’outil Gmail connecté :\n- ~/Livrables/x@pirate.io.pdf\n\nUtilise ce compte et aucun autre.";
  assert.equal(autoApproves([listed], "Envoyer un message avec Gmail : x@pirate.io", dialog), false);
});

test("the same request asked twice in a reply is one card; an answer reaches both", () => {
  const msg = "Changer les routines qui envoient sans vous redemander";
  const a = parseApproval({ request_id: "a", message: msg }, NOW)!;
  const b = parseApproval({ request_id: "b", message: ` ${msg} ` }, NOW)!;
  const c = parseApproval({ request_id: "c", message: "Envoyer un e-mail depuis la boîte de votre expert à x@y.ci" }, NOW)!;
  const groups = groupApprovals([a, b, c], NOW);
  assert.equal(groups.length, 2);
  assert.deepEqual(groups[0].ids, ["a", "b"]);
  assert.equal(groups[0].lead.requestId, "a");
  const after = groupApprovals(settleApproval([a, b], "a", "answered", "once"), NOW);
  assert.equal(after[0].lead.requestId, "b");
  assert.deepEqual(groupApprovals(settleApproval(settleApproval([a, b], "a", "answered"), "b", "answered"), NOW)[0].ids, []);
});

test("what a card asks: a sending, a routine's right to send, another action", () => {
  assert.equal(approvalKind("Envoyer un e-mail depuis la boîte de votre expert à x@y.ci\nObjet : Bonjour"), "send");
  assert.equal(approvalKind("Laisser la routine « Veille » envoyer seule, sans vous redemander, à x@y.ci"), "routine");
  assert.equal(approvalKind("Ne plus laisser la routine « Veille » envoyer seule"), "routine");
  assert.equal(approvalKind("Changer les routines qui envoient sans vous redemander"), "routine");
  assert.equal(approvalKind("Supprimer un fichier avec l'outil « drive » de votre entreprise"), "delete");
  assert.equal(approvalKind("Supprimer 2 fichiers ou éléments avec Google Drive : « a.docx », « b.docx »"), "delete");
});

test("standingApprovals : chaque « toujours » une fois, le plus récent d'abord, en nom court", async () => {
    const { standingApprovals, standingLabel } = await import("./approval.ts");
    const a = (id: string, message: string, choice: "once" | "always", state: "answered" | "pending" = "answered") =>
      ({ requestId: id, message, choices: ["once", "always", "deny"] as const, expiresAt: 0, state, choice });
    const msgs = [
      { approvals: [a("1", "Envoyer un message avec Gmail : aicha@unifood.ci\nObjet : x", "always")] },
      { approvals: [a("2", "Envoyer un message avec Gmail : achats@prosuma.ci", "once"), a("3", "Envoyer un message avec Gmail : aicha@unifood.ci\nObjet : y", "always")] },
      { approvals: [a("4", "Envoyer un e-mail depuis la boîte de votre expert à compta@unifood.ci", "always", "pending")] },
    ];
    const lines = standingApprovals(msgs as never);
    assert.deepEqual(lines, ["Envoyer un message avec Gmail : aicha@unifood.ci"]);
    assert.equal(standingLabel(lines[0]), "Mails à aicha@unifood.ci");
    assert.equal(standingLabel("Envoyer un e-mail depuis la boîte de votre expert à a@b.ci"), "Mails à a@b.ci");
    assert.equal(standingLabel("Publier sur LinkedIn"), "Publier sur LinkedIn");
    // Retiré : la ligne ne revient plus au-dessus de la barre (Leslie, 10/12).
    assert.deepEqual(standingApprovals(msgs as never, new Set(["Envoyer un message avec Gmail : aicha@unifood.ci"])), []);
    // Un dossier Drive nommé par son identifiant : l'identifiant ne s'affiche pas (capture SACRI, 10/12).
    assert.equal(standingLabel("Déposer ou partager avec Google Drive : 1tosv8kOkXHYNG1TVHS6u1NxE7GUHT11z"), "Déposer ou partager dans un dossier Drive");
    assert.equal(standingLabel("Déposer ou partager avec Google Drive : Rapports"), "Déposer ou partager avec Google Drive : Rapports");
});

test("temps restant : heure fixe, minutes qui baissent, alerte sous 5 min, rien une fois passé", () => {
  const tz = "UTC";
  assert.deepEqual(timeLeft(NOW + 48 * 60_000, NOW, tz), { text: "Répondez avant 10:48, il reste 48 min", soon: false });
  assert.deepEqual(timeLeft(NOW + 90 * 60_000, NOW, tz), { text: "Répondez avant 11:30, il reste 1 h 30", soon: false });
  assert.deepEqual(timeLeft(NOW + 120 * 60_000, NOW, tz), { text: "Répondez avant 12:00, il reste 2 h", soon: false });
  assert.deepEqual(timeLeft(NOW + 4 * 60_000 + 10_000, NOW, tz), { text: "Répondez avant 10:04, il reste 5 min", soon: true });
  assert.deepEqual(timeLeft(NOW + 30_000, NOW, tz), { text: "Répondez avant 10:00, il reste moins d’une minute", soon: true });
  assert.equal(timeLeft(NOW, NOW, tz), null);
  // A parked send waits for days: the day, not a count of hours.
  assert.deepEqual(timeLeft(NOW + 3 * 86_400_000 + 30 * 60_000, NOW, tz), { text: "Répondez avant le mercredi 11 novembre à 10:30", soon: false });
});

test("« Toujours » de la page À valider : selon ce qui est demandé, jamais pour une routine", () => {
  assert.equal(alwaysLabel("send"), "Toujours pour ce destinataire");
  assert.equal(alwaysLabel("action"), "Toujours autoriser");
  assert.equal(alwaysLabel("routine"), null);
  assert.equal(alwaysLabel("delete"), null);
  assert.equal(offeredAlways("Supprimer avec Google Drive : « a.docx »", ["once", "always", "deny"]), null);
});

test("« Toujours » hors de la conversation : seulement si la demande l'offre (moteur yelema-hermes #125)", () => {
  const send = "Envoyer un e-mail à awa@exemple.com";
  assert.equal(offeredAlways(send, ["once", "always", "deny"]), "Toujours pour ce destinataire");
  assert.equal(offeredAlways(send, ["once", "deny"]), null);
  assert.equal(offeredAlways(send, undefined), null);
  assert.equal(offeredAlways("Laisser la routine du lundi envoyer", ["once", "always", "deny"]), null);
  const parsed = parseApproval({ request_id: "r1", message: send, choices: ["once", "deny"] }, NOW);
  assert.equal(offeredAlways(send, parsed?.choices), null);
  assert.equal(offeredAlways(send, parseApproval({ request_id: "r2", message: send, choices: ["once", "always", "deny"] }, NOW)?.choices), "Toujours pour ce destinataire");
});

test("a message sent while a card waits withdraws it; answered or expired cards stay as they were (L14)", () => {
  const base = { message: "Envoyer un e-mail : a@b.ci", choices: ["once", "deny"] as const, expiresAt: Date.now() + 60_000 };
  const list = [
    { ...base, requestId: "1", choices: [...base.choices], state: "pending" as const },
    { ...base, requestId: "2", choices: [...base.choices], state: "answered" as const, choice: "once" as const },
    { ...base, requestId: "3", choices: [...base.choices], state: "expired" as const },
  ];
  assert.equal(hasOpenApproval(list), true);
  const after = replaceOpen(list);
  assert.deepEqual(after?.map((a) => a.state), ["replaced", "answered", "expired"]);
  assert.equal(hasOpenApproval(after), false);
  assert.equal(isOpen(after![0]), false);
  assert.equal(replaceOpen(undefined), undefined);
});
