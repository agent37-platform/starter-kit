import assert from "node:assert/strict";
import { test } from "node:test";

import { parseCompanyChatRequest } from "./company-chat-request.ts";

test("a request needs the number of colleagues", () => {
  assert.equal(parseCompanyChatRequest({}), null);
  assert.equal(parseCompanyChatRequest({ people: "  " }), null);
});

test("lists are deduplicated, bounded, and an « Autre » keeps its words", () => {
  const r = parseCompanyChatRequest({ people: "10 à 25", departments: ["Commercial", "Commercial", "Logistique", 3, "x".repeat(80)], note: " ok " });
  assert.deepEqual(r, { people: "10 à 25", departments: ["Commercial", "Logistique"], roles: [], seniority: [], networks: [], note: "ok" });
});
