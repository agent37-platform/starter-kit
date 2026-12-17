import assert from "node:assert/strict";
import { test } from "node:test";
import { applyTurnEvent, settleAssistant, type TurnStep, type TurnStream } from "./turn-events.ts";
import type { ChatMessage } from "../../components/chat/types.ts";

const start = (over: Partial<TurnStream> = {}): TurnStream => ({
  assistant: { id: "a1", role: "assistant", content: "", tools: [] },
  live: "",
  narration: [],
  earlier: [],
  lastStatus: null,
  ...over,
});
const play = (events: [string, Record<string, unknown>][], s = start()): TurnStep => events.reduce<TurnStep>((acc, [e, d]) => applyTurnEvent(acc, e, d), s);

test("texte au fil de l'eau : les morceaux s'ajoutent", () => {
  const s = play([["response.output_text.delta", { text: "Bon" }], ["response.output_text.delta", { text: "jour" }]]);
  assert.equal(s.assistant.content, "Bonjour");
  assert.equal(s.live, "Bonjour");
});

test("un outil commence : le texte d'avant devient une étape gardée à l'écran, la réponse repart de zéro", () => {
  const s = play([
    ["response.output_text.delta", { text: "Je lis vos e-mails." }],
    ["response.tool_call.started", { tool: "gmail_search" }],
  ]);
  assert.equal(s.assistant.content, "");
  assert.deepEqual(s.assistant.said, ["Je lis vos e-mails."]);
  assert.deepEqual(s.narration, ["Je lis vos e-mails."]);
  assert.equal(s.assistant.tools?.[0].status, "running");
});

test("outil annoncé puis lancé : une seule ligne", () => {
  const s = play([
    ["response.tool_call.generating", { tool: "web" }],
    ["response.tool_call.started", { tool: "web", arguments: { q: "x" } }],
  ]);
  assert.equal(s.assistant.tools?.length, 1);
  assert.equal(s.assistant.tools?.[0].generating, false);
});

test("outil fini ou en échec : la ligne change d'état", () => {
  const s = play([
    ["response.tool_call.started", { tool: "a" }],
    ["response.tool_call.started", { tool: "b" }],
    ["response.tool_call.completed", { tool: "a", duration_ms: 1200 }],
    ["response.tool_call.failed", { tool: "b" }],
  ]);
  assert.deepEqual(s.assistant.tools?.map((t) => [t.tool, t.status, t.durationMs]), [["a", "completed", 1200], ["b", "error", undefined]]);
});

test("fin : la réponse finale sans les étapes déjà dites, les messages glissés non lus remontés", () => {
  const s = play([
    ["response.output_text.delta", { text: "Je cherche." }],
    ["response.tool_call.started", { tool: "web" }],
    ["response.completed", { output_text: "Je cherche. Voici le résultat.", pending_steer: "Et 2026 ?" }],
  ]);
  assert.equal(s.terminal, "completed");
  assert.equal(s.assistant.content, "Voici le résultat.");
  assert.equal(s.assistant.said, undefined);
  assert.equal(s.pendingSteer, "Et 2026 ?");
});

test("fin après un message glissé : la partie déjà montrée au-dessus n'est pas répétée", () => {
  const earlier: ChatMessage[] = [{ id: "a0", role: "assistant", content: "Voici le résultat." }];
  const s = play([["response.completed", { output_text: "Voici le résultat." }]], start({ earlier }));
  assert.equal(s.assistant.content, "");
});

test("attente annoncée (quota) : dite sous la bulle, effacée par le texte suivant", () => {
  const waiting = play([["response.status", { kind: "waiting", message: "Toujours là, je travaille." }]]);
  assert.equal(waiting.assistant.status?.kind, "waiting");
  assert.equal(waiting.lastStatus?.kind, "waiting");
  const writing = applyTurnEvent(waiting, "response.output_text.delta", { text: "Voilà" });
  assert.equal(writing.assistant.status, undefined);
  assert.equal(writing.lastStatus, null);
});

test("échec : signalé avec la raison brute, l'état d'attente gardé pour choisir la phrase", () => {
  const s = play([
    ["response.status", { kind: "rate_limit", message: "Quota atteint" }],
    ["response.failed", { error: { message: "quota exceeded" } }],
  ]);
  assert.equal(s.terminal, "failed");
  assert.equal(s.failure, "quota exceeded");
  assert.equal(s.lastStatus?.kind, "rate_limit");
});

test("événement inconnu ou vide : rien ne bouge (même objet, pas de rendu)", () => {
  const s = start();
  assert.equal(applyTurnEvent(s, "response.future", {}), s);
  assert.equal(applyTurnEvent(s, "response.output_text.delta", {}), s);
});

test("coupure sans fin : les outils restent pas en cours, les accords ouverts expirent, l'erreur dans la bulle", () => {
  const m: ChatMessage = {
    id: "a1",
    role: "assistant",
    content: "",
    tools: [{ tool: "web", status: "running", phrase: "" }],
    approvals: [{ requestId: "q", message: "Envoyer ?", state: "pending" } as NonNullable<ChatMessage["approvals"]>[number]],
  };
  const done = settleAssistant(m, "Connexion perdue");
  assert.equal(done.content, "_Connexion perdue_");
  assert.equal(done.tools?.[0].status, "completed");
  assert.equal(done.approvals?.[0].state, "expired");
  assert.equal(settleAssistant({ ...m, content: "Déjà écrit" }, "x").content, "Déjà écrit");
});
