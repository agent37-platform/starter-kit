import { test } from "node:test";
import assert from "node:assert/strict";

const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, v),
};
const { forgetRunningTurn, keepRunningTurn, runningTurn } = await import("./running-turns.ts");

test("un tour en cours rouvert retrouve les messages du membre, pour sa conversation seulement", () => {
  keepRunningTurn("r1", { sessionId: "s1", users: [{ id: "u1", content: "Bonjour", at: 1 }] });
  assert.equal(runningTurn("r1", "s1")?.users[0].content, "Bonjour");
  assert.equal(runningTurn("r1", "s2"), null);
});

test("rien n'est gardé sans message, et la fin du tour l'efface", () => {
  keepRunningTurn("r2", { sessionId: "s1", users: [] });
  assert.equal(runningTurn("r2", "s1"), null);
  forgetRunningTurn("r1");
  assert.equal(runningTurn("r1", "s1"), null);
});
