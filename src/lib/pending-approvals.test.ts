import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { addPending, chipLine, dropPending, openPending, pendingLine, replaceHeld, shortLeft, stripShown, type PendingApproval } from "./pending-approvals.ts";

const p = (requestId: string, askedAt: number, expiresAt = 10_000): PendingApproval => ({
  requestId, agentId: "a", profile: "unifood__fatima", sessionId: "s", responseId: "r", message: "m", expiresAt, askedAt,
});

describe("pending-approvals", () => {
  it("garde une demande une fois, la plus récente en tête ; retire celle qui est répondue", () => {
    let l = addPending([], p("x", 1));
    l = addPending(l, p("y", 2));
    l = addPending(l, { ...p("x", 3), message: "nouvelle copie" });
    assert.deepEqual(l.map((x) => x.requestId), ["x", "y"]);
    assert.equal(l[0].message, "nouvelle copie");
    assert.deepEqual(dropPending(l, "x").map((x) => x.requestId), ["y"]);
    assert.equal(dropPending(l, "z"), l);
  });

  it("n'affiche que les demandes encore ouvertes, de la plus récente à la plus ancienne", () => {
    const l = [p("vieille", 1, 500), p("a", 2), p("b", 5)];
    assert.deepEqual(openPending(l, 1000).map((x) => x.requestId), ["b", "a"]);
  });

  it("la ligne de la cloche est la première ligne, sans le corps du message", () => {
    assert.equal(pendingLine("Envoyer un message avec Gmail : a@b.ci\nObjet : X\n\nBonjour"), "Envoyer un message avec Gmail : a@b.ci");
    assert.match(pendingLine(""), /accord/);
    assert.equal(pendingLine("x".repeat(200)).length, 140);
  });

  it("la puce du bandeau est courte, le temps en deux mots", () => {
    assert.equal(chipLine("Envoyer un message avec Gmail : mariam.toure@unifood.ci\nObjet"), "Envoyer un message avec Gmail : mariam.tour…");
    assert.equal(chipLine("Publier"), "Publier");
    assert.deepEqual(shortLeft(48 * 60_000, 0), { text: "reste 48 min", soon: false });
    assert.deepEqual(shortLeft(65 * 60_000, 0), { text: "reste 1 h 05", soon: false });
    assert.deepEqual(shortLeft(30_000, 0), { text: "moins d’une minute", soon: true });
    assert.equal(shortLeft(0, 1), null);
    assert.deepEqual(shortLeft(7 * 86_400_000 - 120_000, 0), { text: "reste 6 j", soon: false });
  });

  it("le bandeau fermé revient à la première nouvelle demande", () => {
    const open = [p("a", 1), p("b", 2)];
    assert.equal(stripShown(open, new Set()), true);
    assert.equal(stripShown(open, new Set(["a", "b"])), false);
    assert.equal(stripShown([...open, p("c", 3)], new Set(["a", "b"])), true);
    assert.equal(stripShown([], new Set()), false);
  });

  it("les envois rangés d'un expert remplacent ceux connus avant, sans toucher au reste", () => {
    const held = (id: string, profile = "unifood__fatima"): PendingApproval => ({ ...p(`envoi-${id}`, 1), profile, sendId: id, responseId: "" });
    const l = [held("a"), held("b"), p("tour", 2), held("c", "unifood__awa")];
    assert.deepEqual(replaceHeld(l, "a", "unifood__fatima", [held("b"), held("d")]).map((x) => x.requestId), ["envoi-b", "envoi-d", "tour", "envoi-c"]);
    assert.deepEqual(replaceHeld(l, "a", "unifood__fatima", []).map((x) => x.requestId), ["tour", "envoi-c"]);
    // Nothing changed: the same list, so the provider's state does not move.
    assert.equal(replaceHeld(l, "a", "unifood__fatima", [held("a"), held("b")]), l);
    assert.equal(replaceHeld(l, "autre", null, []), l);
  });
});
