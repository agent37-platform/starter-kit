import assert from "node:assert/strict";
import { test } from "node:test";
import { actionsOf, answerDraft, badgeText, closeReply, dueText, inboxReply, mergeInbox, parseInbox, type InboxItem } from "./a-traiter.ts";
import { STOPPED_REASON } from "./nuit.ts";
import type { PendingApproval } from "./pending-approvals.ts";

const NOW = Date.UTC(2026, 11, 17, 9, 0);
const iso = (h: number) => new Date(NOW + h * 3_600_000).toISOString();
const row = (id: string, more: Record<string, unknown> = {}) => ({
  id, kind: "prevenir", source: "greffier", profil: "awa", titre: `Titre ${id}`, detail: null, echeance: null,
  session_id: null, cree_le: iso(-1), etat: "ouvert", lien: null, ...more,
});
const items = (...rows: Record<string, unknown>[]) => parseInbox({ data: rows }, "ag1", "awa");

test("rows are checked one by one: kind, source, title, date, state, link, session", () => {
  const got = items(
    row("ok", { lien: "/livrables", session_id: "web-1", detail: "x".repeat(900) }),
    row("js", { lien: "javascript:alert(1)" }),
    row("pr", { lien: "//evil.example" }),
    row("ht", { lien: "http://exemple.ci" }),
    row("bad kind", {}),
    row("k", { kind: "ordonner" }),
    row("s", { source: "inconnue" }),
    row("t", { titre: "  " }),
    row("d", { cree_le: "hier" }),
    row("e", { etat: "traite" }),
    row("x", { session_id: "a b" }),
    row("envoi-1", { source: "envoi", kind: "valider" }),
  );
  assert.deepEqual(got.map((i) => i.id), ["ok", "js", "pr", "ht", "x"]);
  assert.equal(got[0].link, "/livrables");
  assert.equal(got[0].sessionId, "web-1");
  assert.equal(got[0].detail?.length, 500);
  assert.deepEqual(got.slice(1, 4).map((i) => i.link), [null, null, null]);
  assert.equal(got[4].sessionId, null);
  assert.equal(parseInbox(null, "a", "p").length, 0);
});

test("a watcher proposal (source veilleur) is a « À valider » row with accept, correct, open and ignore", () => {
  const [p] = items(row("veille:0123456789abcdef", { kind: "valider", source: "veilleur", session_id: "veille-1" }));
  assert.equal(p.source, "veilleur");
  assert.equal(p.sendId, null);
  assert.deepEqual(actionsOf(p), ["accepter", "corriger", "ouvrir", "ignorer"]);
  assert.deepEqual(mergeInbox([p], [], NOW).groups.map((g) => g.kind), ["valider"]);
});

test("the instance's reply: no route is nothing to show, a missing expert is empty, anything else an error", () => {
  assert.deepEqual(inboxReply(404, { error: { code: "not_found" } }, "a", "p"), { items: null });
  assert.deepEqual(inboxReply(501, null, "a", "p"), { items: null });
  assert.deepEqual(inboxReply(404, { error: { code: "profile_not_found" } }, "a", "p"), { items: [] });
  assert.equal(inboxReply(500, null, "a", "p"), "error");
  assert.equal((inboxReply(200, { data: [row("a")] }, "a", "p") as { items: InboxItem[] }).items.length, 1);
  assert.deepEqual(closeReply(200), { http: 200, status: "ok" });
  assert.deepEqual(closeReply(409), { http: 409, status: "on_card" });
  assert.deepEqual(closeReply(404), { http: 404, status: "unknown" });
  assert.deepEqual(closeReply(500), { http: 502, status: "error" });
});

const live = (requestId: string, more: Partial<PendingApproval> = {}): PendingApproval => ({
  requestId, agentId: "ag1", profile: "awa", sessionId: "web-9", responseId: "r1", message: "Envoyer à a@b.ci", expiresAt: NOW + 600_000, askedAt: NOW - 60_000, ...more,
});

test("agreements first, a parked send heard twice kept once, the rest grouped by kind, due first then newest", () => {
  const list = items(
    row("p-old", { cree_le: iso(-5) }),
    row("p-new", { cree_le: iso(-1) }),
    row("q-late", { kind: "demander", echeance: iso(30) }),
    row("q-soon", { kind: "demander", echeance: iso(2) }),
    row("v", { kind: "valider" }),
    row("envoi-0123456789abcdef", { kind: "valider", source: "envoi", envoi_id: "0123456789abcdef", echeance: iso(1), session_id: "web-3" }),
    row("envoi-fedcba9876543210", { kind: "valider", source: "envoi", envoi_id: "fedcba9876543210", echeance: iso(-1) }),
    row("tache-t1", { kind: "demander", source: "tache", detail: "pid 32 exited with code 1", cree_le: iso(-2) }),
  );
  const inbox = mergeInbox(list, [live("envoi-0123456789abcdef", { sendId: "0123456789abcdef", expiresAt: NOW + 3_600_000 }), live("a1"), live("gone", { expiresAt: NOW - 1 })], NOW);
  assert.deepEqual(inbox.approvals.map((p) => p.requestId), ["a1", "envoi-0123456789abcdef"]);
  assert.deepEqual(inbox.groups.map((g) => [g.kind, g.items.map((i) => i.id)]), [
    ["valider", ["v"]],
    ["demander", ["q-soon", "q-late", "tache-t1"]],
    ["prevenir", ["p-new", "p-old"]],
  ]);
  assert.equal(inbox.groups[1].items[2].detail, STOPPED_REASON, "the engine's words never reach the member");
  assert.equal(inbox.count, 8);
});

test("a parked send only the instance knows is answered on its card, like the bell's", () => {
  const [send] = items(row("envoi-0123456789abcdef", { kind: "valider", source: "envoi", envoi_id: "0123456789abcdef", detail: "Envoyer\nCorps", echeance: iso(1), session_id: "web-3" }));
  const { approvals, count } = mergeInbox([send], [], NOW);
  assert.equal(count, 1);
  assert.deepEqual({ ...approvals[0] }, { requestId: "envoi-0123456789abcdef", sendId: "0123456789abcdef", agentId: "ag1", profile: "awa", sessionId: "web-3", responseId: "", message: "Envoyer\nCorps", expiresAt: NOW + 3_600_000, askedAt: NOW - 3_600_000 });
});

test("a send an event's turn parked is an agreement too, answered on its card", () => {
  const [ev] = items(row("envoi-2222222222222222", { kind: "valider", source: "evenement", envoi_id: "2222222222222222", titre: "Événement extérieur non vérifié — Envoyer à c@d.ci", echeance: iso(2), session_id: "web-5" }));
  assert.equal(ev.sendId, "2222222222222222");
  const { approvals, groups } = mergeInbox([ev], [], NOW);
  assert.deepEqual([approvals.map((p) => p.sendId), groups.length], [["2222222222222222"], 0]);
});

test("buttons by kind: validate, answer, or note; open the conversation, else the link", () => {
  const [v, q, p, l, n] = items(
    row("v", { kind: "valider", session_id: "web-1" }),
    row("q", { kind: "demander" }),
    row("p", { session_id: "web-2", lien: "/livrables" }),
    row("l", { lien: "/livrables" }),
    row("n"),
  );
  assert.deepEqual(actionsOf(v), ["accepter", "corriger", "ouvrir", "ignorer"]);
  assert.deepEqual(actionsOf(q), ["repondre", "ignorer"]);
  assert.deepEqual(actionsOf(p), ["ouvrir", "fait", "ignorer"]);
  assert.deepEqual(actionsOf(l), ["lien", "fait", "ignorer"]);
  assert.deepEqual(actionsOf(n), ["fait", "ignorer"]);
});

test("an answer goes to the item's conversation, or names what it answers in a new one", () => {
  assert.deepEqual(answerDraft({ sessionId: "web-1", title: "Dû demain. Je le prépare ?" }, "  Oui  "), { sessionId: "web-1", text: "Oui" });
  assert.deepEqual(answerDraft({ sessionId: null, title: "Je relance ?" }, "Non, on décale"), { sessionId: null, text: "À propos de « Je relance ? » : Non, on décale" });
});

test("due dates in words, badge bounded", () => {
  assert.deepEqual(dueText(NOW - 1, NOW), { text: "En retard", late: true });
  assert.deepEqual(dueText(NOW + 5 * 3_600_000, NOW), { text: "Aujourd’hui, 14:00", late: false });
  assert.deepEqual(dueText(NOW + 24 * 3_600_000, NOW), { text: "Demain, 09:00", late: false });
  assert.equal(dueText(NOW + 4 * 86_400_000, NOW)?.text, "Le 21 déc.");
  assert.equal(dueText(null, NOW), null);
  assert.equal(badgeText(0), null);
  assert.equal(badgeText(7), "7");
  assert.equal(badgeText(140), "99+");
});
