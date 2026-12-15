import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { SPEAK_MAX_CHARS, speakRequest } from "./speak.ts";

describe("speakRequest", () => {
  it("garde le texte et l'expert", () => {
    assert.deepEqual(speakRequest(JSON.stringify({ text: " Bonjour. ", expert: "comptable" })), { text: "Bonjour.", expert: "comptable" });
  });
  it("écarte un expert illisible sans refuser la lecture", () => {
    assert.deepEqual(speakRequest(JSON.stringify({ text: "Bonjour.", expert: "../x" })), { text: "Bonjour.", expert: null });
  });
  it("refuse un corps vide, sans texte ou qui n'est pas du JSON", () => {
    assert.equal(speakRequest(""), null);
    assert.equal(speakRequest(JSON.stringify({ text: "  " })), null);
    assert.equal(speakRequest("{"), null);
  });
  it("coupe un texte trop long au plafond du back-office", () => {
    assert.equal(speakRequest(JSON.stringify({ text: "a".repeat(SPEAK_MAX_CHARS + 10) }))?.text.length, SPEAK_MAX_CHARS);
  });
});
