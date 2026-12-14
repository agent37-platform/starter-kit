import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isHiddenReply } from "./hidden-reply.ts";
import { dayLines } from "./message-times.ts";

const reply = (content: string, more: { at?: number; tools?: unknown[]; files?: string[]; approvals?: unknown[] } = {}) => ({ role: "assistant", content, ...more });

describe("hidden replies", () => {
  it("an empty reply or one reduced to [SILENT] is hidden, once finished", () => {
    assert.equal(isHiddenReply(reply(""), false, false), true);
    assert.equal(isHiddenReply(reply("[SILENT]", { tools: [{}] }), false, false), true);
    assert.equal(isHiddenReply(reply(""), true, false), false);
    assert.equal(isHiddenReply(reply("Bonjour"), false, false), false);
  });

  it("kept: a file, an approval, a routine's own thread, a question", () => {
    assert.equal(isHiddenReply(reply("[SILENT]", { files: ["a.pdf"] }), false, false), false);
    assert.equal(isHiddenReply(reply("", { approvals: [{}] }), false, false), false);
    assert.equal(isHiddenReply(reply("[SILENT]"), false, true), false);
    assert.equal(isHiddenReply({ role: "user", content: "" }, false, false), false);
  });

  it("a hidden reply leaves no day line alone: the next shown message carries it", () => {
    const now = Date.UTC(2026, 11, 14, 12);
    const msgs = [reply("Hier", { at: now - 86_400_000 }), reply("[SILENT]", { at: now - 3_600_000 }), reply("Bonjour", { at: now })];
    const ats = msgs.map((m) => (isHiddenReply(m, false, false) ? null : m.at));
    assert.deepEqual(dayLines(ats, now, "UTC"), ["Hier", null, "Aujourd’hui"]);
  });
});
