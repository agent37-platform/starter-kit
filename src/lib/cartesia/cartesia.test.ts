import assert from "node:assert/strict";
import { test } from "node:test";
import { isVoiceId, parseAccessToken, pickVoice, voiceGender } from "./speech.ts";

const VOICE = "7c58f4a4-a72c-42fa-a503-41b9408820f3";

test("voix : la première voix française fr-FR du genre du pronom", () => {
  assert.equal(voiceGender("elle"), "feminine");
  assert.equal(voiceGender("il"), "masculine");
  assert.equal(voiceGender(null), "masculine");
  const body = {
    data: [
      { id: "c6ccfe32-6bee-484a-a8a2-7a51bee93f99", language: "fr", status: "active", accents: [{ locale: "fr-CA", is_native: true }] },
      { id: "x", language: "fr", accents: [{ locale: "fr-FR" }] },
      { id: VOICE, language: "fr", status: "active", accents: [{ locale: "fr-FR", is_native: true }] },
    ],
  };
  assert.equal(pickVoice(body), VOICE);
  assert.equal(pickVoice({ data: [body.data[0]] }), "c6ccfe32-6bee-484a-a8a2-7a51bee93f99");
  assert.equal(pickVoice({ data: [{ id: VOICE, language: "en", accents: [{ locale: "en-US" }] }] }), null);
  assert.equal(pickVoice(null), null);
  assert.equal(isVoiceId(VOICE), true);
  assert.equal(isVoiceId("../x"), false);
});

test("jeton d'accès Cartesia : une chaîne sans espace, bornée", () => {
  assert.equal(parseAccessToken({ token: "eyJhbGciOi.abc-_" }), "eyJhbGciOi.abc-_");
  assert.equal(parseAccessToken({ token: "a b" }), null);
  assert.equal(parseAccessToken({ token: "x".repeat(4097) }), null);
  assert.equal(parseAccessToken({ token: "" }), null);
  assert.equal(parseAccessToken(null), null);
});
