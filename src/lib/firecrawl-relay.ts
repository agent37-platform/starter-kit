// Firecrawl for the experts: an instance calls with its apps token, the relay adds Yelema's key, so no instance
// ever holds it. Pure (lookups injected): tested.
import { fetchUntilHeaders } from "./fetch-timeout.ts";
import { boundedBytes, tokenLimit } from "./instance-limits.ts";
import { instanceBearer } from "./profile-token.ts";
import { serverTiming } from "./server-timing.ts";

export const FIRECRAWL_ORIGIN = "https://api.firecrawl.dev";
const MAX_REQUEST_BYTES = 1024 * 1024;
const HEADERS_TIMEOUT_MS = 120_000;

export interface FirecrawlDeps {
  /** The instance of an apps token's hash; throws when the lookup is down. */
  rowOfHash(hash: string): Promise<{ agent37_id: string; workspace_id: string } | null>;
  /** This deployment's workspace; throws `{ status }` (< 500: no client here). */
  pinnedWorkspaceId(): Promise<string | undefined>;
  apiKey(): string | undefined;
  /** Per-token budget, seconds to wait when over. */
  limit?: (token: string) => number | null;
  log?: (line: string) => void;
}

const errorJson = (status: number, error: string) => Response.json({ error }, { status });

/** `v1|v2` then `scrape|search|map`; null for anything else. */
export function firecrawlPath(segments: readonly string[]): string | null {
  return segments.length === 2 && /^v[12]$/.test(segments[0]) && /^(scrape|search|map)$/.test(segments[1]) ? segments.join("/") : null;
}

export function firecrawlRelay(deps: FirecrawlDeps) {
  const limit = deps.limit ?? tokenLimit(300);
  const log = deps.log ?? ((line: string) => console.info(line));

  return async function relay(request: Request, segments: readonly string[]): Promise<Response> {
    const started = performance.now();
    if (request.method !== "POST") return new Response(null, { status: 405, headers: { allow: "POST" } });
    const path = firecrawlPath(segments);
    if (!path) return errorJson(404, "not found");

    const token = /^Bearer\s+(.+)$/i.exec(request.headers.get("authorization") ?? "")?.[1]?.trim();
    if (!token) return errorJson(401, "missing bearer token");
    const wait = limit(token);
    if (wait !== null) return new Response(JSON.stringify({ error: "too many requests" }), { status: 429, headers: { "content-type": "application/json", "retry-after": String(wait) } });
    // A profile token's seal is only checked by the back office: refused here, the apps token is enough.
    const bearer = instanceBearer(token);
    if (!bearer || bearer.profile) return errorJson(401, "invalid token");

    let pinned: string | undefined;
    let row: Awaited<ReturnType<FirecrawlDeps["rowOfHash"]>>;
    try {
      pinned = await deps.pinnedWorkspaceId();
    } catch (e) {
      const status = (e as { status?: unknown } | null)?.status;
      return typeof status === "number" && status < 500 ? errorJson(401, "invalid token") : errorJson(503, "token lookup unavailable");
    }
    try {
      row = await deps.rowOfHash(bearer.hash);
    } catch {
      return errorJson(503, "token lookup unavailable");
    }
    if (!row || (pinned && row.workspace_id !== pinned)) return errorJson(401, "invalid token");

    const key = deps.apiKey();
    if (!key) return errorJson(503, "firecrawl relay not configured");
    const body = await boundedBytes(request, MAX_REQUEST_BYTES);
    if (body === null) return errorJson(413, "request too large");

    const forwarding = performance.now();
    let upstream: Response;
    try {
      // redirect: "manual", or fetch would carry the key across a redirect.
      upstream = await fetchUntilHeaders(`${FIRECRAWL_ORIGIN}/${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
        body,
        redirect: "manual",
        cache: "no-store",
      }, HEADERS_TIMEOUT_MS);
    } catch {
      log(`[firecrawl] ${row.agent37_id} ${path} 502 ${Math.round(performance.now() - forwarding)}`);
      return errorJson(502, "firecrawl upstream unavailable");
    }
    const amont = performance.now() - forwarding;
    log(`[firecrawl] ${row.agent37_id} ${path} ${upstream.status} ${Math.round(amont)}`);
    if (upstream.status >= 300 && upstream.status < 400) {
      await upstream.body?.cancel().catch(() => undefined);
      return errorJson(502, "upstream redirect refused");
    }
    const headers = new Headers({ "cache-control": "no-store", "server-timing": serverTiming(forwarding - started, amont) });
    const type = upstream.headers.get("content-type");
    if (type) headers.set("content-type", type);
    return new Response(upstream.body, { status: upstream.status, headers });
  };
}
