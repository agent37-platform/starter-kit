import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { keepOffered, offeredModel, sameOfferedModel } from "./offered-models.ts";

describe("modèles proposés par Yelema", () => {
  it("le menu ne garde que les modèles proposés, sous leur libellé, dans l'ordre de la liste", () => {
    const listed = [
      { id: "claude-opus-4-5-20251101", label: "claude-opus-4-5-20251101", provider: "anthropic" },
      { id: "claude-sonnet-5-5", label: "claude-sonnet-5-5", provider: "anthropic" },
      { id: "claude-haiku-4-5-20251001", label: "Claude Haiku 4.5", provider: "anthropic" },
      { id: "claude-opus-5-5", label: "claude-opus-5-5", provider: "anthropic" },
      { id: "gpt-5.2", label: "GPT-5.2", provider: "openai" },
    ];
    assert.deepEqual(keepOffered(listed), [
      { id: "claude-opus-5-5", label: "Opus 5.5", provider: "anthropic" },
      { id: "claude-sonnet-5-5", label: "Sonnet 5.5", provider: "anthropic" },
    ]);
  });

  it("l'alias de la passerelle Yelema porte le même libellé", () => {
    assert.deepEqual(keepOffered([{ id: "anthropic/claude-sonnet-5.5", label: "x" }]), [{ id: "anthropic/claude-sonnet-5.5", label: "Sonnet 5.5" }]);
  });

  it("un identifiant inconnu, vide ou absent n'est pas proposé", () => {
    for (const id of ["claude-opus-4-5-20251101", "default", "", null, undefined]) assert.equal(offeredModel(id), null);
    assert.deepEqual(keepOffered([]), []);
  });

  it("l'identifiant Anthropic et l'alias de la passerelle sont le même modèle, dans les deux sens", () => {
    assert.ok(sameOfferedModel("anthropic/claude-opus-5.5", "claude-opus-5-5"));
    assert.ok(sameOfferedModel("claude-opus-5-5", "anthropic/claude-opus-5.5"));
    assert.ok(sameOfferedModel("claude-haiku-5-5", "claude-haiku-5-5"));
    assert.ok(!sameOfferedModel("claude-opus-5-5", "anthropic/claude-sonnet-5.5"));
  });

  it("un identifiant inconnu n'est égal qu'à lui-même ; vide ou absent, à rien", () => {
    assert.ok(sameOfferedModel("gpt-5.2", "gpt-5.2"));
    assert.ok(!sameOfferedModel("gpt-5.2", "claude-opus-5-5"));
    for (const [a, b] of [[null, null], ["", ""], [undefined, "claude-opus-5-5"], ["claude-opus-5-5", null]] as const) assert.ok(!sameOfferedModel(a, b));
  });
});
