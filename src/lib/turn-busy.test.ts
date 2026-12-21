import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { busyResponseId, joinMode } from "./turn-busy.ts";

describe("turn busy", () => {
  it("reads the running response from a 409 session_busy, from the gateway or this app's route", () => {
    assert.equal(busyResponseId(409, { error: { code: "session_busy", message: "A response is already running on this session.", response_id: "resp_1" } }), "resp_1");
    assert.equal(busyResponseId(409, { error: { code: "session_busy", message: "…" } }), null);
    assert.equal(busyResponseId(409, { error: { code: "duplicate_message", response_id: "resp_1" } }), null);
    assert.equal(busyResponseId(409, { error: { code: "session_busy", response_id: "../x" } }), null);
    assert.equal(busyResponseId(502, { error: { code: "session_busy", response_id: "resp_1" } }), null);
    assert.equal(busyResponseId(409, null), null);
    assert.equal(busyResponseId(409, "texte"), null);
  });

  it("joins as send does: text steers into the turn, files or a waiting queue go after it", () => {
    assert.equal(joinMode(0, 0), "steer");
    assert.equal(joinMode(1, 0), "queue");
    assert.equal(joinMode(0, 1), "queue");
  });
});
