// « déplacé ou renommé » only when the drive says so: a space that sleeps, a session that ended or a network that
// dropped is not a file gone, and its download stays offered.
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";

import { fileGone } from "./file-gone.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});
const answer = (status: number) => {
  globalThis.fetch = (async () => new Response(status === 416 ? null : "x", { status })) as typeof fetch;
};

describe("fileGone", () => {
  it("asks the first byte only", async () => {
    let range: string | null = null;
    globalThis.fetch = (async (_url: string, init: RequestInit) => {
      range = new Headers(init.headers).get("range");
      return new Response("x", { status: 206 });
    }) as typeof fetch;
    assert.equal(await fileGone("/api/agents/a/files/content?path=x"), false);
    assert.equal(range, "bytes=0-0");
  });

  it("is gone on a 404", async () => {
    answer(404);
    assert.equal(await fileGone("/x"), true);
  });

  it("is not gone when the space, the session or the network fails, nor for an empty file", async () => {
    for (const status of [401, 416, 429, 500, 502, 503, 504]) {
      answer(status);
      assert.equal(await fileGone("/x"), false, String(status));
    }
    globalThis.fetch = (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;
    assert.equal(await fileGone("/x"), false);
  });
});
