import assert from "node:assert/strict";
import { test } from "node:test";
import { callEcho, callFiles, pickCall, plausibleDuration, summaryLines } from "./call-conversation.ts";
import type { CallRecord } from "./voice.ts";

const call = (id: string, startedAt: string): CallRecord => ({ id, expert: "fatima", language: "fr", status: "ended", startedAt, endedAt: null, durationSeconds: 60, subject: null, summary: [], subjectPending: false });

test("l'appel d'une conversation : le sien, sinon le plus proche à 10 min près", () => {
  const calls = [call("a", "2026-11-20T14:05:00Z"), call("b", "2026-11-20T09:00:00Z")];
  assert.equal(pickCall(calls, "b", null)?.id, "b");
  assert.equal(pickCall(calls, "x", Date.UTC(2026, 10, 20, 14, 7))?.id, "a");
  assert.equal(pickCall(calls, "x", Date.UTC(2026, 10, 20, 12, 0)), null);
});

test("les fichiers de l'appel : écrits pendant l'appel et le quart d’heure d’après, dossiers exclus", () => {
  const t = Date.UTC(2026, 10, 20, 14, 0);
  const f = (name: string, min: number, type = "file") => ({ name, path: `~/Livrables/Fatima/${name}`, type, size: 1, modified: t + min * 60_000 });
  const got = callFiles([f("avant.pdf", -30), f("plan.pptx", 5), f("Dossier", 6, "directory"), f("visuel.png", 22), f("tard.docx", 30)], t, t + 10 * 60_000);
  assert.deepEqual(got, ["~/Livrables/Fatima/visuel.png", "~/Livrables/Fatima/plan.pptx"]);
});

test("les fichiers produits après l'appel, jusqu'à la dernière réponse de la conversation", () => {
  const t = Date.UTC(2026, 10, 20, 14, 0);
  const f = (name: string, min: number) => ({ name, path: `/home/node/Livrables/Awa/${name}`, type: "file", size: 1, modified: t + min * 60_000 });
  const got = callFiles([f("plan.pptx", 5), f("synthese.docx", 70), f("autre.pdf", 200)], t, t + 10 * 60_000, t + 65 * 60_000);
  assert.deepEqual(got, ["/home/node/Livrables/Awa/synthese.docx", "/home/node/Livrables/Awa/plan.pptx"]);
});

test("une durée d'appel de plusieurs jours n'est pas montrée", () => {
  assert.equal(plausibleDuration(35), 35);
  assert.equal(plausibleDuration(39438 * 60 + 50), null);
  assert.equal(plausibleDuration(null), null);
  assert.equal(plausibleDuration(-3), null);
});

test("le résumé sans les titres de parties gardés comme lignes", () => {
  assert.deepEqual(summaryLines(["Rien n'a été décidé.", "Transcription :", " ", "Résumé :"]), ["Rien n'a été décidé."]);
});

test("la réponse « Sujet, Résumé, Transcription » d'un ancien appel donne le sujet et le résumé", () => {
  const echo = callEcho(
    "Sujet : Présentation de ce que sait faire Awa\n\nRésumé :\n\n- L'utilisateur a demandé à Awa de se présenter.\n- Rien n'a été décidé.\n\nTranscription :\nUtilisateur : Bonjour.\nToi : Bonjour, c'est Awa."
  );
  assert.deepEqual(echo, { subject: "Présentation de ce que sait faire Awa", summary: ["L'utilisateur a demandé à Awa de se présenter.", "Rien n'a été décidé."] });
  assert.equal(callEcho("Voici le plan de la semaine.\nRésumé : trois points."), null);
});
