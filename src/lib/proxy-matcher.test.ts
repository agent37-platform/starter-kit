import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { crossSiteWrite } from "./csrf.ts";
import { PROXY_MATCHER } from "./proxy-matcher.ts";

const passes = (path: string) => new RegExp(`^${PROXY_MATCHER}$`).test(path);

describe("PROXY_MATCHER", () => {
  it("est la valeur écrite dans proxy.ts", () => {
    assert.ok(readFileSync(new URL("../proxy.ts", import.meta.url), "utf8").includes(JSON.stringify(PROXY_MATCHER)));
  });

  it("fait passer les pages et les routes par le proxy", () => {
    for (const p of ["/", "/login", "/experts/abc", "/api/agents/x/chat/responses", "/api/auth/login", "/api/health", "/api/meetings/minutes"]) assert.equal(passes(p), true, p);
  });

  it("un suffixe de fichier statique n'excuse jamais une route d'API", () => {
    for (const p of ["/api/agents/x/files/content.png", "/api/agents/x/channels/relay/a.svg", "/api/mcp/own.mp4", "/api/x.webp"]) assert.equal(passes(p), true, p);
  });

  it("laisse dehors les fichiers statiques et le trafic des instances", () => {
    for (const p of ["/_next/static/chunks/a.js", "/_next/image", "/favicon.ico", "/logos/yelema.svg", "/experts/pied/a.webp", "/yele/yele.mp4", "/api/yele-mcp", "/api/composio-mcp", "/api/firecrawl/v2/scrape", "/v2/scrape", "/v1/search", "/api/memory-mcp", "/api/stt/v1/audio/transcriptions", "/api/webhooks/meetstream", "/api/webhooks/recall", "/api/meetings/icons/video.png", "/api/meetings/photo/visage.png", "/api/salon-voice", "/api/salon-voice/session", "/api/salon-voice/ask"]) assert.equal(passes(p), false, p);
  });

  it("les accords d'envoi des routines passent par la garde CSRF du proxy : un retrait venu d'un autre site est refusé", () => {
    for (const p of ["/api/agents/x/routines/j1/send-permission", "/api/agents/x/routines/send-permissions", "/api/agents/x/chat/pending-approvals/0123456789abcdef"]) assert.equal(passes(p), true, p);
    const h = (o: Record<string, string>) => ({ get: (n: string) => o[n.toLowerCase()] ?? null });
    assert.equal(crossSiteWrite("DELETE", h({ "sec-fetch-site": "cross-site", origin: "https://pirate.example" }), "app.yelema.ai"), true);
    assert.equal(crossSiteWrite("POST", h({ "sec-fetch-site": "same-origin" }), "app.yelema.ai"), false);
  });
});
