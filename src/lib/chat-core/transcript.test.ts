import assert from "node:assert/strict";
import { test } from "node:test";
import { isStaleRead } from "./rules.ts";
import { mapHistory, mergeLiveRun, threadOnRead, type RunBubbles } from "./transcript.ts";
import type { ChatMessage } from "../../components/chat/types.ts";

const T = 1_800_000_000_000;
const u = (id: string, content: string, at?: number): ChatMessage => ({ id, role: "user", content, ...(at ? { at } : {}) });
const a = (id: string, content: string, at?: number): ChatMessage => ({ id, role: "assistant", content, ...(at ? { at } : {}) });
const run = (over: Partial<RunBubbles> = {}): RunBubbles => ({
  done: false,
  users: [u("u1", "Le budget ?", T)],
  earlier: [],
  assistant: a("a1", "Je regarde"),
  queue: [],
  sent: { role: "user", content: "Le budget ?", at: T },
  responseId: "r1",
  ...over,
});
const before = [u("h1", "Bonjour", T - 60_000), a("h2", "Bonjour !", T - 59_000)];

test("historique lu en plein tour : la question déjà écrite par Hermes ne s'affiche pas deux fois", () => {
  const read = [...before, u("h3", "Le budget ?", T + 1_000)];
  assert.deepEqual(mergeLiveRun(read, run()).map((m) => m.id), ["h1", "h2", "u1", "a1"]);
});

test("envoi pendant un rafraîchissement : la question et la réponse en cours restent à l'écran", () => {
  assert.deepEqual(mergeLiveRun(before, run()).map((m) => m.id), ["h1", "h2", "u1", "a1"]);
});

test("messages en attente : affichés après la réponse en cours, dans l'ordre", () => {
  const r = run({ queue: [{ user: u("q1", "Et 2025 ?") }, { user: u("q2", "Et 2026 ?") }] });
  assert.deepEqual(mergeLiveRun(before, r).map((m) => m.id), ["h1", "h2", "u1", "a1", "q1", "q2"]);
});

test("message glissé dans la réponse : la partie déjà écrite reste au-dessus", () => {
  const r = run({ earlier: [a("a0", "Voici le début"), u("s1", "Ajoute 2026")], assistant: a("a1", "") });
  assert.deepEqual(mergeLiveRun(before, r).map((m) => m.id), ["h1", "h2", "u1", "a0", "s1", "a1"]);
});

test("tour fini : la conversation relue fait foi", () => {
  assert.equal(mergeLiveRun(before, run({ done: true })), before);
});

test("lecture tardive : une lecture partie avant la copie gardée ne la remplace pas", () => {
  assert.equal(isStaleRead(T + 500, T), true);
  assert.equal(isStaleRead(T, T + 500), false);
  assert.equal(isStaleRead(undefined, T), false);
});

test("lecture qui répond sans tour connu : la conversation telle quelle", () => {
  assert.deepEqual(threadOnRead(before, null, null), { messages: before, streaming: false, forget: false, refetch: false });
});

test("tour en cours à la lecture : superposé, toujours en cours", () => {
  const v = threadOnRead(before, run(), "r1");
  assert.deepEqual([v.messages.length, v.streaming, v.forget, v.refetch], [4, true, false, false]);
});

test("tour fini pendant la lecture (la lecture le nomme encore) : ses bulles restent", () => {
  const v = threadOnRead(before, run({ done: true }), "r1");
  assert.deepEqual(v.messages.map((m) => m.id), ["h1", "h2", "u1", "a1"]);
  assert.deepEqual([v.streaming, v.forget, v.refetch], [false, true, false]);
});

test("tour rejoint fini pendant la lecture, sans bulle du membre : relire la conversation", () => {
  const v = threadOnRead(before, run({ done: true, users: [] }), "r1");
  assert.deepEqual([v.messages, v.streaming, v.forget, v.refetch], [before, false, true, true]);
});

test("tour fini et déjà enregistré : la conversation relue, le tour oublié", () => {
  const v = threadOnRead(before, run({ done: true }), null);
  assert.deepEqual([v.messages, v.streaming, v.forget, v.refetch], [before, false, true, false]);
});

test("transcription : message glissé montré sans son marqueur, fichiers en pastilles", () => {
  const rows = mapHistory([
    { id: "1", session_id: "s", role: "user", content: "[OUT-OF-BAND USER MESSAGE]\nAjoute 2026\n[/OUT-OF-BAND USER MESSAGE]", created_at: T / 1000 },
    { id: "2", session_id: "s", role: "assistant", content: "Fait.", created_at: T / 1000 + 5, files: ["Livrables/b.xlsx"] },
  ]);
  assert.deepEqual(rows.map((m) => [m.id, m.content, m.steered ?? false, m.at]), [
    ["1", "Ajoute 2026", true, T],
    ["2", "Fait.", false, T + 5_000],
  ]);
  assert.deepEqual(rows[1].files, ["Livrables/b.xlsx"]);
});
