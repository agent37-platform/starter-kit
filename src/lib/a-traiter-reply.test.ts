import assert from "node:assert/strict";
import { test } from "node:test";
import { leaveReply, REPLY_MS, takeReplies, type ReplyNote } from "./a-traiter-reply.ts";

const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};
const NOW = 1_800_000_000_000;
const note = (more: Partial<ReplyNote> = {}): ReplyNote => ({ agentId: "ag1", profile: "awa", itemId: "g1", sessionId: "web-1", title: "Je relance ?", at: NOW, ...more });

test("an answer closes its item once sent in its conversation, once", () => {
  const s = memory();
  leaveReply(s, note());
  assert.deepEqual(takeReplies(s, { agentId: "ag1", profile: "awa", sessionId: "web-2", text: "Oui" }, NOW), [], "another conversation");
  assert.deepEqual(takeReplies(s, { agentId: "ag1", profile: "koffi", sessionId: "web-1", text: "Oui" }, NOW), [], "another expert");
  assert.deepEqual(takeReplies(s, { agentId: "ag1", profile: "awa", sessionId: "web-1", text: "Oui, modifié" }, NOW).map((n) => n.itemId), ["g1"]);
  assert.deepEqual(takeReplies(s, { agentId: "ag1", profile: "awa", sessionId: "web-1", text: "Oui" }, NOW), [], "spent");
});

test("without a conversation: the new one must quote the title; old notes and replaced ones drop", () => {
  const s = memory();
  leaveReply(s, note({ sessionId: null, itemId: "g2" }));
  leaveReply(s, note({ sessionId: null, itemId: "g2", title: "Je relance demain ?" }));
  assert.deepEqual(takeReplies(s, { agentId: "ag1", profile: "awa", sessionId: "new", text: "Bonjour" }, NOW), []);
  assert.deepEqual(takeReplies(s, { agentId: "ag1", profile: "awa", sessionId: "new", text: "À propos de « Je relance demain ? » : non" }, NOW).map((n) => n.itemId), ["g2"]);
  leaveReply(s, note());
  assert.deepEqual(takeReplies(s, { agentId: "ag1", profile: "awa", sessionId: "web-1", text: "x" }, NOW + REPLY_MS), [], "too old");
  assert.deepEqual(takeReplies(null, { agentId: "ag1", profile: "awa", sessionId: "web-1", text: "x" }, NOW), []);
});
