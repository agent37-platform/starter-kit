import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { afterEach, describe, it } from "node:test";

import { firecrawlRelay, type FirecrawlDeps } from "./firecrawl-relay.ts";

const TOKEN = "yapps_instance1";
const HASH = createHash("sha256").update(TOKEN).digest("hex");
const ROW = { agent37_id: "inst00001", workspace_id: "ws1" };
const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

function relay(over: Partial<FirecrawlDeps> = {}, lines: string[] = []) {
  return firecrawlRelay({
    rowOfHash: async (h) => (h === HASH ? ROW : null),
    pinnedWorkspaceId: async () => "ws1",
    apiKey: () => "fc-server-key",
    limit: () => null,
    log: (l) => lines.push(l),
    ...over,
  });
}
const post = (body: BodyInit = '{"url":"https://example.com"}', token: string | null = TOKEN, method = "POST") =>
  new Request("https://app.test/api/firecrawl/v2/scrape", { method, headers: token ? { authorization: `Bearer ${token}` } : {}, body: method === "GET" ? undefined : body });

describe("relais Firecrawl", () => {
  it("refuse ce qui n'est pas un POST (405) et tout autre chemin (404)", async () => {
    assert.equal((await relay()(post(undefined, TOKEN, "GET"), ["v2", "scrape"])).status, 405);
    for (const p of [["v2", "crawl"], ["v3", "scrape"], ["v1"], ["v1", "map", "x"], ["..", "scrape"]]) assert.equal((await relay()(post(), p)).status, 404, p.join("/"));
  });

  it("401 sans jeton, jeton inconnu, jeton de profil, instance d'un autre client ; 503 si la recherche tombe", async () => {
    assert.equal((await relay()(post(undefined, null), ["v2", "scrape"])).status, 401);
    assert.equal((await relay()(post(undefined, "yapps_other"), ["v2", "scrape"])).status, 401);
    assert.equal((await relay()(post(undefined, `yprof1.${HASH}.fatima.${"0".repeat(64)}`), ["v2", "scrape"])).status, 401);
    assert.equal((await relay({ pinnedWorkspaceId: async () => "ws2" })(post(), ["v2", "scrape"])).status, 401);
    assert.equal((await relay({ pinnedWorkspaceId: () => Promise.reject({ status: 404 }) })(post(), ["v2", "scrape"])).status, 401);
    assert.equal((await relay({ rowOfHash: () => Promise.reject(new Error("down")) })(post(), ["v2", "scrape"])).status, 503);
  });

  it("429 au-delà du budget du jeton", async () => {
    const res = await relay({ limit: () => 12 })(post(), ["v2", "scrape"]);
    assert.equal(res.status, 429);
    assert.equal(res.headers.get("retry-after"), "12");
  });

  it("503 sans clé serveur, 413 au-delà d'1 Mio", async () => {
    const res = await relay({ apiKey: () => undefined })(post(), ["v2", "scrape"]);
    assert.equal(res.status, 503);
    assert.deepEqual(await res.json(), { error: "firecrawl relay not configured" });
    assert.equal((await relay()(post("x".repeat(1024 * 1024 + 1)), ["v2", "scrape"])).status, 413);
  });

  it("transmet le corps avec la clé serveur et rend statut, type, corps et Server-Timing", async () => {
    let seen: { url: string; init: RequestInit } | undefined;
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      seen = { url, init };
      return new Response('{"success":true}', { status: 201, headers: { "content-type": "application/json", "set-cookie": "a=b" } });
    }) as typeof fetch;
    const lines: string[] = [];
    const res = await relay({}, lines)(post(), ["v2", "scrape"]);
    assert.equal(seen?.url, "https://api.firecrawl.dev/v2/scrape");
    const headers = seen?.init.headers as Record<string, string>;
    assert.equal(headers.authorization, "Bearer fc-server-key");
    assert.equal(headers["content-type"], "application/json");
    assert.equal(seen?.init.redirect, "manual");
    assert.equal(new TextDecoder().decode(seen?.init.body as Uint8Array), '{"url":"https://example.com"}');
    assert.equal(res.status, 201);
    assert.equal(res.headers.get("content-type"), "application/json");
    assert.equal(res.headers.get("set-cookie"), null);
    assert.match(res.headers.get("server-timing") ?? "", /^relais;dur=\d+, amont;dur=\d+$/);
    assert.equal(await res.text(), '{"success":true}');
    assert.match(lines[0], /^\[firecrawl\] inst00001 v2\/scrape 201 \d+$/);
    assert.ok(!lines[0].includes("example.com"));
  });

  it("502 sur une redirection ou une panne de Firecrawl", async () => {
    globalThis.fetch = (async () => new Response(null, { status: 302, headers: { location: "https://elsewhere.test" } })) as typeof fetch;
    assert.equal((await relay()(post(), ["v1", "map"])).status, 502);
    globalThis.fetch = (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;
    const res = await relay()(post(), ["v1", "search"]);
    assert.equal(res.status, 502);
    assert.deepEqual(await res.json(), { error: "firecrawl upstream unavailable" });
  });
});
