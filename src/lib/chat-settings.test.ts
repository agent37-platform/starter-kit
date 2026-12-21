import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { parseChatSettings } from "./chat-settings.ts";

describe("réglages du chat gardés par le compte", () => {
  it("un choix complet, partiel ou remis à zéro est lu", () => {
    const opus = { model: "anthropic/claude-opus-5.5", provider: "custom:Yelema", reasoningEffort: "high" };
    assert.deepEqual(parseChatSettings(opus), opus);
    assert.deepEqual(parseChatSettings({ reasoningEffort: "low" }), { model: null, provider: null, reasoningEffort: "low" });
    assert.equal(parseChatSettings(null), null);
  });

  it("une forme inattendue est refusée", () => {
    for (const bad of [undefined, "opus", [], 3, { model: 3 }, { model: "" }, { provider: "x".repeat(101) }, { reasoningEffort: "max" }]) {
      assert.equal(parseChatSettings(bad), undefined, JSON.stringify(bad));
    }
  });
});
