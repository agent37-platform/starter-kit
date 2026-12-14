import assert from "node:assert/strict";
import { test } from "node:test";
import { screenWait, screenWaitMs } from "./computer-wait.ts";

test("20 s for a screen already opened, 90 s the first time or while the instance wakes", () => {
  assert.equal(screenWaitMs(screenWait(false, "running")), 20_000);
  assert.equal(screenWaitMs(screenWait(false, null)), 20_000);
  assert.equal(screenWait(true, "running"), "first");
  assert.equal(screenWaitMs(screenWait(true, "running")), 90_000);
  for (const s of ["sleeping", "waking", "starting"]) assert.equal(screenWait(false, s), "waking", s);
  assert.equal(screenWaitMs(screenWait(false, "waking")), 90_000);
});
