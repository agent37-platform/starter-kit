import assert from "node:assert/strict";
import { test } from "node:test";
import { batchQueued, FOLLOW_UP_HEADER, hasWritten, insertBefore, isSteer, placeSplit, sentenceCut, splitReply, steerText, takeWaiting } from "./chat-queue.ts";
import { unreadSteerCount } from "./chat-core/rules.ts";

test("one message goes out as it is", () => {
  assert.deepEqual(batchQueued([{ text: " Bonjour ", files: ["/a"] }]), { text: "Bonjour", files: ["/a"] });
});

test("several messages become one turn, in order, under a header, files merged once", () => {
  const out = batchQueued([
    { text: "Ajoute le budget", files: ["/a.pdf"] },
    { text: "", files: ["/b.png", "/a.pdf"] },
    { text: "Et la date", files: [] },
  ]);
  assert.equal(out.text, `${FOLLOW_UP_HEADER}\n\nAjoute le budget\n\nEt la date`);
  assert.deepEqual(out.files, ["/a.pdf", "/b.png"]);
});

test("files alone send no text", () => {
  assert.deepEqual(batchQueued([{ text: "", files: ["/a"] }, { text: " ", files: ["/b"] }]), { text: "", files: ["/a", "/b"] });
});

test("pending_steer covers the latest steers only", () => {
  assert.equal(unreadSteerCount(["a", "b", "c"], "b\nc"), 2);
  assert.equal(unreadSteerCount(["a", " c "], "c"), 1);
  assert.equal(unreadSteerCount(["a"], "autre chose"), 0);
  assert.equal(unreadSteerCount([], "x"), 0);
});

test("a stored steer shows as the user's own words", () => {
  const stored = "[OUT-OF-BAND USER MESSAGE — a direct message from the user, delivered once]\nAjoute la date\n[/OUT-OF-BAND USER MESSAGE]";
  assert.equal(steerText(stored), "Ajoute la date");
  assert.equal(steerText("Bonjour"), "Bonjour");
});

test("a message sent during a reply sits before that reply; with no reply on screen, at the end", () => {
  const list = [{ id: "u1" }, { id: "a1" }];
  assert.deepEqual(insertBefore(list, "a1", { id: "u2" }).map((m) => m.id), ["u1", "u2", "a1"]);
  assert.deepEqual(insertBefore(list, "zz", { id: "u2" }).map((m) => m.id), ["u1", "a1", "u2"]);
});

test("a stored steer is recognised by Hermes's marker, a plain message is not", () => {
  assert.equal(isSteer("[OUT-OF-BAND USER MESSAGE — a direct message from the user]\nd'ailleurs vérifie pour tous\n[/OUT-OF-BAND USER MESSAGE]"), true);
  assert.equal(isSteer("Peux-tu activer les routines ?"), false);
});

test("un message ajouté pendant une réponse déjà écrite la coupe : la réponse reprend dessous", () => {
  const m = { id: "a1", content: "Voici le plan", status: "réfléchit", tools: [{ status: "completed" }, { status: "running" }], approvals: [{ state: "answered" }, { state: "pending" }] };
  assert.equal(hasWritten(m), true);
  assert.equal(hasWritten({ id: "a0", content: " ", tools: [] }), false);
  const { frozen, next } = splitReply(m, "a2");
  assert.equal(frozen.id, "a1");
  // Cut at the last whole word: « plan » may still be written (« planning »), so it goes on below.
  assert.equal(frozen.content, "Voici le");
  assert.equal(frozen.status, undefined);
  assert.deepEqual(frozen.tools, [{ status: "completed" }]);
  assert.deepEqual(frozen.approvals, [{ state: "answered" }]);
  assert.equal(next.id, "a2");
  assert.equal(next.content, "plan");
  assert.deepEqual(next.tools, [{ status: "running" }]);
  assert.deepEqual(next.approvals, [{ state: "pending" }]);
  const list = [{ id: "u1" }, { id: "a1" }, { id: "q1" }];
  assert.deepEqual(placeSplit(list, "a1", { id: "a1" }, { id: "u2" }, { id: "a2" }).map((x) => x.id), ["u1", "a1", "u2", "a2", "q1"]);
  assert.deepEqual(placeSplit([{ id: "u1" }], "zz", { id: "a1" }, { id: "u2" }, { id: "a2" }).map((x) => x.id), ["u1", "u2", "a2"]);
});

test("une réponse coupée par un message ajouté l'est en fin de phrase, sinon de mot, jamais au milieu", () => {
  const cut = (t: string) => t.slice(0, sentenceCut(t));
  assert.equal(cut("Voici le plan. Je commence par le bud"), "Voici le plan. ");
  assert.equal(cut("Premier point.\n\n- Le devis est pr"), "Premier point.\n\n");
  assert.equal(cut("« C'est fait. » Ensuite on reg"), "« C'est fait. » ");
  assert.equal(cut("Tout est prêt."), "Tout est prêt.");
  assert.equal(cut("Le taux passe à 3."), "Le taux passe à ");
  assert.equal(cut("Je regarde le devis de mars et"), "Je regarde le devis de mars ");
  assert.equal(cut("Bonj"), "Bonj");
  assert.equal(cut("Il a dit « oui. »"), "Il a dit « oui. »");
  const { frozen, next, tail } = splitReply({ id: "a1", content: "Voici le plan. Je commence par le bud", tools: [] }, "a2");
  assert.equal(frozen.content, "Voici le plan.");
  assert.equal(next.content, "Je commence par le bud");
  assert.equal(tail, "Je commence par le bud");
});

test("la coupe se fait sur le texte brut ; chaque part reste masquée", () => {
  const raw = "Clé reçue. Voici sk-ant-abcdefghijklmnopqr et la sui";
  const { frozen, next, tail } = splitReply({ id: "a1", content: "masqué", tools: [] }, "a2", raw);
  assert.equal(frozen.content, "Clé reçue.");
  assert.equal(tail, "Voici sk-ant-abcdefghijklmnopqr et la sui");
  assert.ok(!next.content.includes("sk-ant-"));
});

test("les messages en attente d'un tour jamais nommé en sortent, pour partir ailleurs", () => {
  const a = { id: "a" };
  const b = { id: "b" };
  const run = { waiting: [b], steered: [a, b] };
  assert.deepEqual(takeWaiting(run), [b]);
  assert.deepEqual(run.steered, [a]);
  assert.deepEqual(run.waiting, []);
  assert.deepEqual(takeWaiting(run), []);
  assert.deepEqual(takeWaiting({ steered: [a] }), []);
});
