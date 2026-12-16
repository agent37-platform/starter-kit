import assert from "node:assert/strict";
import { test } from "node:test";
import { clearedSessionCookieOptions, sessionCookieOptions } from "./session-cookie.ts";

test("the session cookie is cleared with the attributes that set it, or the browser keeps a __Host- cookie", () => {
  const { maxAge, ...rest } = clearedSessionCookieOptions;
  const { maxAge: _kept, ...set } = sessionCookieOptions;
  assert.equal(maxAge, 0);
  assert.deepEqual(rest, set);
  assert.equal(rest.path, "/");
});
