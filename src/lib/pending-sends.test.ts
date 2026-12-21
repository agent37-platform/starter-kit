import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  alwaysOffer,
  answerOutcome,
  answerReply,
  applyOutcome,
  cardOf,
  freshParked,
  heldApprovals,
  isHeld,
  listReply,
  localAfter,
  localsAfterRead,
  parseSends,
  replacedBySend,
  statusAt,
  threadSends,
  turnCardSignals,
  UNSURE_NOTE,
  type PendingSend,
} from "./pending-sends.ts";

const NOW = Date.parse("2026-12-04T10:00:00Z");
const ID = "0123456789abcdef";
const FP = "a".repeat(64);
const row = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: ID, session_id: "s1", status: "pending", message: "Envoyer un message avec Gmail : awa@x.ci\nObjet : Devis\n\nBonjour", fingerprint: FP,
  choices: ["once", "deny"], created_at: "2026-12-04T09:58:00.000Z", expires_at: "2026-12-11T09:58:00.000Z", result: null, ...over,
});
const send = (over: Partial<PendingSend> = {}): PendingSend => ({ ...parseSends({ data: [row()] })[0], ...over });

describe("pending-sends: the list", () => {
  it("reads a row of the contract", () => {
    assert.deepEqual(parseSends({ data: [row()] }), [{
      id: ID, sessionId: "s1", status: "pending", message: "Envoyer un message avec Gmail : awa@x.ci\nObjet : Devis\n\nBonjour", fingerprint: FP,
      createdAt: Date.parse("2026-12-04T09:58:00Z"), expiresAt: Date.parse("2026-12-11T09:58:00Z"), result: null, routine: null, blocked: [], channel: null,
    }]);
  });

  it("drops what cannot be answered or placed, keeps the text as text, sorts oldest first", () => {
    assert.deepEqual(parseSends(null), []);
    assert.deepEqual(parseSends({ data: "x" }), []);
    assert.deepEqual(parseSends({ data: [row({ id: "../x" }), row({ status: "new" }), row({ fingerprint: "abc" }), row({ session_id: "" }), null, 3] }), []);
    const l = parseSends({ data: [row({ id: "f".repeat(16), created_at: "2026-12-04T09:59:00Z" }), row({ message: "<img onerror=x>", result: "x".repeat(3000), status: "failed" })] });
    assert.deepEqual(l.map((s) => s.id), [ID, "f".repeat(16)]);
    assert.equal(l[0].message, "<img onerror=x>");
    assert.equal(l[0].result?.length, 2001);
    assert.match(parseSends({ data: [row({ message: "" })] })[0].message, /accord/);
  });

  it("an instance or a gateway without the route: nothing to show, and no error", () => {
    for (const http of [404, 405, 501]) assert.deepEqual(listReply(http, null), { sends: null });
    assert.deepEqual(listReply(200, { data: [] }), { sends: [] });
    assert.deepEqual(listReply(200, { data: [row()] }), { sends: parseSends({ data: [row()] }) });
    assert.deepEqual(listReply(200, "<html>"), { sends: [] });
    for (const http of [500, 502, 401]) assert.equal(listReply(http, null), "error");
  });

  it("a send listed as waiting past its deadline no longer waits", () => {
    const s = send({ expiresAt: NOW - 1 });
    assert.equal(statusAt(s, NOW), "expired");
    assert.equal(isHeld(s, NOW), false);
    assert.equal(isHeld(send(), NOW), true);
    assert.equal(statusAt(send({ status: "done", expiresAt: 0 }), NOW), "done");
    assert.equal(statusAt(send({ expiresAt: 0 }), NOW), "expired");
  });
});

describe("pending-sends: the instance's answer, relayed by the route", () => {
  it("200: the outcome, its sentence and whether the thread has it", () => {
    assert.deepEqual(answerReply(200, { status: "done", id: ID, session_id: "s1", message: "E-mail envoyé à awa@x.ci.", in_thread: true }), { http: 200, body: { status: "done", message: "E-mail envoyé à awa@x.ci.", in_thread: true } });
    assert.deepEqual(answerReply(200, { status: "denied", message: "" }).body, { status: "denied", message: "", in_thread: false });
  });

  it("409, 404, 400 keep their status and name why; nothing internal goes through", () => {
    for (const status of ["mismatch", "running", "expired", "unavailable", "done"]) assert.deepEqual(answerReply(409, { status, arguments: { to: "x" } }), { http: 409, body: { status } });
    assert.deepEqual(answerReply(409, { error: { code: "session_busy", message: "A turn is running" } }), { http: 409, body: { status: "session_busy" } });
    assert.deepEqual(answerReply(404, { status: "unknown" }), { http: 404, body: { status: "unknown" } });
    assert.deepEqual(answerReply(404, { error: { code: "pending_not_found" } }), { http: 404, body: { status: "pending_not_found" } });
    assert.deepEqual(answerReply(404, "<html>"), { http: 404, body: { status: "unknown" } });
    assert.deepEqual(answerReply(400, { error: { code: "validation_error" } }), { http: 400, body: { status: "validation_error" } });
  });

  it("anything else reads as « cannot tell »", () => {
    for (const [http, raw] of [[502, { error: { code: "pending_failed" } }], [501, {}], [200, {}], [200, { status: "pending" }], [504, null]] as const) {
      assert.deepEqual(answerReply(http, raw), { http: 502, body: { status: "error" } });
    }
  });
});

describe("pending-sends: what a click comes to", () => {
  it("settled: done, failed, denied", () => {
    assert.deepEqual(answerOutcome(200, { status: "done", message: "Envoyé.", in_thread: true }), { kind: "settled", status: "done", inThread: true, message: "Envoyé." });
    assert.deepEqual(answerOutcome(200, { status: "failed", message: "Compte déconnecté", in_thread: false }), { kind: "settled", status: "failed", inThread: false, message: "Compte déconnecté" });
    assert.deepEqual(answerOutcome(200, { status: "denied" }), { kind: "settled", status: "denied", inThread: false, message: null });
  });

  it("mismatch, running, expired, already settled, gone, invalid: the list is read again", () => {
    assert.equal(answerOutcome(409, { status: "mismatch" }).kind, "stale");
    assert.match(answerOutcome(409, { status: "mismatch" }).kind === "stale" ? (answerOutcome(409, { status: "mismatch" }) as { note: string }).note : "", /changé/);
    for (const status of ["running", "expired", "done", "denied", "failed", "interrupted", ""]) assert.deepEqual(answerOutcome(409, { status }), { kind: "stale", note: null });
    assert.equal(answerOutcome(404, { status: "unknown" }).kind, "stale");
    assert.equal(answerOutcome(400, { status: "error" }).kind, "stale");
  });

  it("session_busy and unavailable: the same answer can be given again", () => {
    assert.equal(answerOutcome(409, { status: "session_busy" }).kind, "retry");
    assert.equal(answerOutcome(409, { status: "unavailable" }).kind, "retry");
  });

  it("a cut, a timeout, a 5xx, a 200 without outcome: unsure, never « sent »", () => {
    for (const [http, body] of [[null, null], [502, { status: "error" }], [500, "<html>"], [200, {}], [401, { error: { code: "unauthorized" } }]] as const) {
      assert.deepEqual(answerOutcome(http, body), { kind: "unsure", note: UNSURE_NOTE });
    }
  });
});

describe("pending-sends: the card", () => {
  it("waits: clickable; our answer is out: not clickable", () => {
    assert.deepEqual(cardOf(send(), undefined, NOW), { state: "pending", clickable: true, note: null, recheck: false });
    assert.deepEqual(cardOf(send(), { phase: "sending", choice: "once" }, NOW), { state: "sending", clickable: false, note: null, recheck: false });
  });

  it("is never clickable once running, settled, interrupted or past its deadline", () => {
    for (const status of ["running", "done", "failed", "denied", "interrupted", "expired"] as const) {
      assert.deepEqual(cardOf(send({ status }), undefined, NOW), { state: status, clickable: false, note: null, recheck: false });
    }
    assert.equal(cardOf(send({ expiresAt: NOW }), undefined, NOW).state, "expired");
    assert.equal(cardOf(send({ expiresAt: NOW }), { phase: "retry", note: "x" }, NOW).clickable, false);
  });

  it("an unconfirmed answer blocks the buttons until the list is read; a retry gives them back with its reason", () => {
    const unsure = localAfter(answerOutcome(null, null), "once");
    assert.deepEqual(cardOf(send(), unsure, NOW), { state: "pending", clickable: false, note: UNSURE_NOTE, recheck: true });
    const read = localsAfterRead({ [ID]: unsure, other: { phase: "sending", choice: "deny" } });
    assert.deepEqual(read.other, { phase: "sending", choice: "deny" });
    assert.deepEqual(cardOf(send(), read[ID], NOW), { state: "pending", clickable: true, note: UNSURE_NOTE, recheck: false });
    // The list says it left after all: the card follows the list.
    assert.equal(cardOf(send({ status: "done" }), read[ID], NOW).state, "done");
    const busy = localAfter(answerOutcome(409, { status: "session_busy" }), "once");
    assert.equal(cardOf(send(), busy, NOW).clickable, true);
    assert.match(cardOf(send(), busy, NOW).note ?? "", /Réessayez/);
  });

  it("a settled answer shows on the card; its sentence only when the thread does not have it", () => {
    const done = answerOutcome(200, { status: "done", message: "E-mail envoyé.", in_thread: false });
    const list = applyOutcome([send(), send({ id: "f".repeat(16) })], ID, done);
    assert.deepEqual(list.map((s) => s.status), ["done", "pending"]);
    assert.equal(localAfter(done, "once").note, "E-mail envoyé.");
    assert.equal(localAfter(answerOutcome(200, { status: "done", message: "E-mail envoyé.", in_thread: true }), "once").note, null);
    const failed = answerOutcome(200, { status: "failed", message: "Compte déconnecté", in_thread: false });
    assert.equal(applyOutcome([send()], ID, failed)[0].result, "Compte déconnecté");
    assert.equal(localAfter(failed, "once").note, null);
    const same = [send()];
    assert.equal(applyOutcome(same, ID, answerOutcome(409, { status: "mismatch" })), same);
  });
});

describe("pending-sends: in the conversation", () => {
  const at = (iso: string): number => Date.parse(iso);
  it("shows what waits or runs, what was just answered, and a closed send only until the member writes again", () => {
    const list = [
      send({ id: "1".repeat(16), status: "done", createdAt: at("2026-12-01T08:00:00Z") }),
      send({ id: "2".repeat(16), status: "failed", createdAt: at("2026-12-04T09:30:00Z") }),
      send({ id: "3".repeat(16) }),
      send({ id: "4".repeat(16), status: "interrupted", createdAt: at("2026-12-01T08:00:00Z") }),
      send({ id: "5".repeat(16), sessionId: "s2" }),
      send({ id: "6".repeat(16), status: "denied", createdAt: at("2026-12-01T08:00:00Z") }),
    ];
    const ids = (lastUserAt: number | null, touched: string[] = []): string => threadSends(list, "s1", lastUserAt, new Set(touched), NOW).map((s) => s.id[0]).join("");
    assert.equal(ids(at("2026-12-04T09:00:00Z")), "234");
    assert.equal(ids(at("2026-12-04T09:45:00Z")), "34");
    assert.equal(ids(null), "34");
    assert.equal(ids(at("2026-12-04T09:45:00Z"), ["6".repeat(16)]), "346");
    assert.deepEqual(threadSends(list, null, null, new Set(), NOW), []);
  });

  it("an expired card of the turn gives way to the same request parked around its deadline", () => {
    const expiresAt = at("2026-12-04T09:58:00Z");
    const card = { message: "Envoyer un message avec Gmail : awa@x.ci\nObjet : Devis", expiresAt, state: "pending" };
    assert.equal(replacedBySend(card, [send()], NOW), true);
    assert.equal(replacedBySend({ ...card, state: "expired", expiresAt: NOW + 60_000 }, [send({ createdAt: NOW })], NOW), true);
    // Still open, answered, another request, or a send of another day: the card stays.
    assert.equal(replacedBySend({ ...card, expiresAt: NOW + 60_000 }, [send()], NOW), false);
    assert.equal(replacedBySend({ ...card, state: "answered" }, [send()], NOW), false);
    assert.equal(replacedBySend({ ...card, message: "Envoyer un message avec Gmail : autre@x.ci" }, [send()], NOW), false);
    assert.equal(replacedBySend(card, [send({ createdAt: expiresAt - 3 * 86_400_000 })], NOW), false);
    assert.equal(replacedBySend(card, [], NOW), false);
  });

  it("the cards of the turn say when to read the list again", () => {
    const cards = [{ state: "pending", expiresAt: NOW + 90_000 }, { state: "pending", expiresAt: NOW + 30_000 }, { state: "pending", expiresAt: NOW - 1 }, { state: "expired", expiresAt: NOW + 5 }, { state: "answered", expiresAt: NOW + 1 }, { state: "sending", expiresAt: NOW + 2 }];
    assert.deepEqual(turnCardSignals(cards, NOW), { nextDeadline: NOW + 30_000, expired: 1 });
    assert.deepEqual(turnCardSignals([], NOW), { nextDeadline: null, expired: 0 });
  });
});

describe("envois mis de côté par une routine (R8/R9)", () => {
  const routineRow = (over: Record<string, unknown> = {}) => row({ routine: { job: "a1b2c3", nom: "Relances" }, bloques: ["awa@x.ci"], canal: "gmail", ...over });

  it("lit la routine, les destinataires bloqués et le canal ; un envoi de conversation n'en a pas", () => {
    const [s] = parseSends({ data: [routineRow()] });
    assert.deepEqual(s.routine, { job: "a1b2c3", name: "Relances" });
    assert.deepEqual(s.blocked, ["awa@x.ci"]);
    assert.equal(s.channel, "gmail");
    assert.deepEqual(parseSends({ data: [routineRow({ routine: "a1b2c3" })] })[0].routine, { job: "a1b2c3", name: null });
    const plain = parseSends({ data: [row()] })[0];
    assert.equal(plain.routine, null);
    assert.deepEqual(plain.blocked, []);
  });

  it("un destinataire illisible vide la liste : « Toujours » n'est pas proposé", () => {
    const [s] = parseSends({ data: [routineRow({ bloques: ["awa@x.ci", "<script>"] })] });
    assert.deepEqual(s.blocked, []);
    assert.equal(alwaysOffer(s, () => true), null);
  });

  it("M4 : l'empreinte de la consigne avec laquelle la routine a tourné, si l'instance la donne et qu'elle est valable", () => {
    const sha = "c".repeat(64);
    assert.deepEqual(parseSends({ data: [routineRow({ routine: { job: "a1b2c3", nom: "Relances", consigne_sha256: sha } })] })[0].routine, { job: "a1b2c3", name: "Relances", consigneSha256: sha });
    assert.deepEqual(parseSends({ data: [routineRow({ routine: { job: "a1b2c3", consigne_sha256: "pas-un-hash" } })] })[0].routine, { job: "a1b2c3", name: null });
  });

  it("« Toujours » : seulement d'une routine, par un canal connu, chaque destinataire accepté", () => {
    const s = parseSends({ data: [routineRow()] })[0];
    assert.deepEqual(alwaysOffer(s, () => true), { routine: "Relances", recipients: ["awa@x.ci"] });
    assert.equal(alwaysOffer({ ...s, channel: null }, () => true), null);
    assert.equal(alwaysOffer({ ...s, routine: null }, () => true), null);
    assert.equal(alwaysOffer(s, () => false), null);
  });

  it("« Envoyer cette fois » ou « Toujours » non signé, ou refusé par l'instance : rien n'est parti, on peut réessayer", () => {
    assert.deepEqual(answerReply(403, { error: { code: "forbidden" } }), { http: 409, body: { status: "unsigned" } });
    const o = answerOutcome(409, { status: "unsigned", message: "Ajoutez au moins un destinataire." });
    assert.deepEqual(o, { kind: "retry", note: "Rien n’est parti : Ajoutez au moins un destinataire." });
    const bare = answerOutcome(409, { status: "unsigned" });
    assert.equal(bare.kind, "retry");
    assert.match(bare.kind === "retry" ? bare.note : "", /^Rien n’est parti/);
  });

  it("cloche : les envois en attente ; annonce : ceux d'une routine, une seule fois", () => {
    const list = parseSends({ data: [routineRow(), row({ id: "1123456789abcdef" }), routineRow({ id: "2123456789abcdef", status: "done" })] });
    assert.deepEqual(heldApprovals(list, "ag", "p", NOW).map((p) => p.sendId), [ID, "1123456789abcdef"]);
    assert.deepEqual(freshParked(list, NOW - 3_600_000, new Set(), NOW).map((s) => s.id), [ID]);
    assert.deepEqual(freshParked(list, NOW - 3_600_000, new Set([ID]), NOW), []);
    assert.deepEqual(freshParked(list, NOW, new Set(), NOW), []);
  });
});
