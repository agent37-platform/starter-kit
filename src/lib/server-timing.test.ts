import assert from "node:assert/strict";
import { it } from "node:test";

import { serverTiming } from "./server-timing.ts";

it("Server-Timing : relais seul, ou relais puis amont, en ms entières", () => {
  assert.equal(serverTiming(3.4), "relais;dur=3");
  assert.equal(serverTiming(12.6, 840.2), "relais;dur=13, amont;dur=840");
});
