import assert from "node:assert/strict";
import { test } from "node:test";
import { sendsOnHide } from "./deferred-delete.ts";

test("a hidden tab sends the deletions on a phone only", () => {
  assert.equal(sendsOnHide("hidden", true), true);
  assert.equal(sendsOnHide("hidden", false), false);
  assert.equal(sendsOnHide("visible", true), false);
});
