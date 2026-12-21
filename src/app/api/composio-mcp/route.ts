import { boundedBytes, tokenLimit } from "@/lib/instance-limits";
import { randomUUID } from "node:crypto";
import { after } from "next/server";
import { instanceFetch } from "@/lib/agent37";
import { rowOfHash, type TokenRow } from "@/lib/apps-instance";
import { callerProfile, instanceBearer } from "@/lib/profile-token";
import { profileTokenAccounts } from "@/lib/profile-token-server";
import { asService } from "@/lib/service-call";
import { backoffice, BackofficeError, type ComposioCallsDeclaration } from "@/lib/backoffice";
import { composioUserId, hashAppsToken, listConnections, mintMcpSession, rawTools, stageFile, type McpSession } from "@/lib/composio";
import { accountState, pinnedAccounts } from "@/lib/connection-accounts";
import { condenseMetaTools } from "@/lib/composio-meta";
import { addDirectTools, directCall, directTools, directToolsEnabled, runDirectCall, type DirectAccount, type DirectCall, type DirectOutcome, type DirectTool } from "@/lib/direct-tools";
import { extractComposioCalls } from "@/lib/composio-usage";
import { formatEmailCalls } from "@/lib/composio-email";
import { beforeDeadline, fetchUntilHeaders } from "@/lib/fetch-timeout";
import {
  addBridgeTool,
  bridgeAnswer,
  bridgeCall,
  isToolsList,
  runBridgeCall,
  toolkitOf,
  type BridgeDeps,
} from "@/lib/livrables-bridge";
import { stagePathArguments } from "@/lib/livrables-paths";
import { memo } from "@/lib/memo";
import { backofficeUrl, directToolsFlag } from "@/lib/runtime-config";
import { serverTiming } from "@/lib/server-timing";
import { pinnedWorkspaceId } from "@/lib/tenant";
import { TenantError } from "@/lib/tenant-resolver";

// The MCP proxy between the experts and Yelema's Composio: the only place their tool traffic meets
// the key. Each instance's Hermes has an `apps` MCP server pointed here with its own Bearer token
// (the yelema-hermes image writes it into every profile from ~/.yelema/apps-mcp.json). The token
// maps to the instance, and the request is forwarded to a Composio tool session scoped to the
// MEMBER who owns it, so an expert only ever reaches its own member's connected accounts. Every
// client shares one database, so a token of another client's workspace is refused here too.
// Each tool execution that goes through is declared to the back office, which prices and stores it:
// by name only, and never in the expert's way (see declareCalls).
// Adapted from agent37-platform/hermes-openclaw-composio.
export const maxDuration = 300;

const FORWARD_REQUEST_HEADERS = ["content-type", "accept", "mcp-session-id", "mcp-protocol-version", "last-event-id"] as const;
const FORWARD_RESPONSE_HEADERS = ["content-type", "mcp-session-id", "mcp-protocol-version"] as const;

// One Composio session per member and set of default accounts, minted once per server instance and reused until
// Composio answers 404 (evicted) or 401 (key changed); then it is re-minted and the request replayed once.
const sessions = memo<McpSession>({ ttlMs: 12 * 60 * 60_000, maxEntries: 500, maxFlightMs: 30_000 });
const sessionKey = (userId: string, pins: Record<string, string[]>) => `${userId}|${JSON.stringify(pins)}`;

function getSession(userId: string, pins: Record<string, string[]>): Promise<McpSession> {
  // A pin Composio refuses (account gone since) must not cost the expert its tools: unpinned then.
  return sessions.get(sessionKey(userId, pins), () => mintMcpSession(userId, pins).catch((e) => (Object.keys(pins).length ? mintMcpSession(userId) : Promise.reject(e))));
}

// The member's default account per tool, chosen on the Intégrations screen and kept by the back office. Read
// at most once a minute per instance (and agent); the last answer stands while the back office is away.
const pinsCache = memo<Record<string, string[]>>({ ttlMs: 60_000, staleOnErrorMs: 6 * 60 * 60_000, maxEntries: 2000, maxFlightMs: 20_000 });

async function defaultPins(token: string, workspace: string, profile: string | null): Promise<Record<string, string[]>> {
  if (!backofficeUrl()) return {};
  try {
    return await pinsCache.get(`${hashAppsToken(token)}|${profile ?? ""}`, async () => pinnedAccounts((await backoffice.appsAccounts(token, workspace, profile ?? undefined)).defaults ?? {}));
  } catch (e) {
    // 404: a back office without the route yet. Anything else is kept quiet past the first line.
    if (!(e instanceof BackofficeError && e.status === 404)) console.warn("[composio-mcp] default accounts unavailable:", e instanceof Error ? e.message : e);
    return {};
  }
}

// Upstream answers its headers once the tool has run; the body may then stream.
const FORWARD_HEADERS_TIMEOUT_MS = 150_000;

function forward(session: McpSession, request: Request, body: ArrayBuffer | undefined): Promise<Response> {
  const headers: Record<string, string> = { ...session.headers };
  for (const name of FORWARD_REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value) headers[name] = value;
  }
  // redirect: "manual", or fetch would carry the Composio key across a cross-origin redirect.
  return fetchUntilHeaders(session.url, {
    method: request.method,
    headers,
    body: request.method === "POST" ? body : undefined,
    redirect: "manual",
    cache: "no-store",
  }, FORWARD_HEADERS_TIMEOUT_MS);
}

function errorJson(status: number, error: string): Response {
  return Response.json({ error }, { status });
}

const RETRY_DELAY_MS = 1_000;

// Tells the back office which tools this request executed. Started once Composio has answered and
// never awaited: the answer streams to the expert meanwhile, and nothing that happens here reaches
// it. A declaration that does not get through is lost; there is no queue.
function declareCalls(token: string, row: { agent37_id: string; workspace_id: string }, body: ArrayBuffer | undefined, httpStatus: number): void {
  if (!body || !backofficeUrl()) return;
  const occurredAt = new Date().toISOString();
  const sent = (async () => {
    // Let the answer leave first: a large body takes a moment to read.
    await new Promise((resolve) => setTimeout(resolve, 0));
    const calls = extractComposioCalls(new TextDecoder().decode(body));
    if (calls.length === 0) return;
    // Fixed once: a second try must carry the same id and the same calls to be counted once.
    const declaration: ComposioCallsDeclaration = { requestId: randomUUID(), occurredAt, httpStatus, calls };
    for (let attempt = 1; ; attempt++) {
      try {
        await backoffice.reportComposioCalls(token, row.workspace_id, declaration);
        return;
      } catch (e) {
        const status = e instanceof BackofficeError ? e.status : 0;
        // Only an outage is worth a second try; the back office's own refusals are final.
        if ((status === 0 || status >= 500) && attempt === 1) {
          await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
          continue;
        }
        const what = `[composio-mcp] ${row.agent37_id}: ${calls.length} tool call(s) not recorded (${status || "error"})`;
        // A refused body is ours to fix: the extraction let something out of the back office's bounds.
        if (status === 400) console.error(`${what}: declaration refused, check extractComposioCalls`);
        // 401 is expected while an instance is being rewired, 404 from a back office without the route.
        else console.warn(what);
        return;
      }
    }
  })().catch(() => {});
  try {
    // Keeps the function alive until the declaration is in, where the host would otherwise freeze it.
    after(() => sent);
  } catch {
    // Outside a request there is nothing to keep alive.
  }
}

// The Livrables bridge (src/lib/livrables-bridge.ts): files of the instance's drive staged in Composio's
// storage, for the bridge tool or for a tool given a path (src/lib/livrables-paths.ts). Answered here,
// never forwarded: Composio does not know the tool. Every path is checked before it reaches the
// instance (the files API reads anything there, keys included).
const BRIDGE_READ_TIMEOUT_MS = 60_000;

function bridgeDeps(agentId: string): BridgeDeps {
  return {
    open: async (path) => {
      const qs = new URLSearchParams({ path, disposition: "attachment" });
      const res = await asService("composio-mcp", () => instanceFetch(agentId, `/v1/files/content?${qs}`, { signal: AbortSignal.timeout(BRIDGE_READ_TIMEOUT_MS) }));
      const length = Number(res.headers.get("content-length") ?? NaN);
      return { status: res.status, size: Number.isFinite(length) ? length : null, type: res.headers.get("content-type"), bytes: async () => new Uint8Array(await res.arrayBuffer()) };
    },
    stage: (bytes, name, mimetype, tool) => stageFile(bytes, name, mimetype, tool, toolkitOf(tool)),
    warn: (what) => console.warn(`[composio-mcp] ${agentId}: ${what}`),
  };
}

// Direct app tools (src/lib/direct-tools.ts): the member's connected apps listed under their real slug and run
// here. Off unless COMPOSIO_DIRECT_TOOLS says "on".
const ACCOUNTS_TIMEOUT_MS = 8_000;
const DIRECT_TIMEOUT_MS = 120_000;

async function activeAccounts(userId: string): Promise<DirectAccount[]> {
  const { connections } = await beforeDeadline(listConnections(userId), ACCOUNTS_TIMEOUT_MS, "composio connections");
  return connections
    .filter((c) => accountState(c) === "active" && !!c.toolkitSlug)
    .map((c) => ({ id: c.id, toolkit: (c.toolkitSlug as string).toLowerCase(), alias: c.alias ?? null }));
}

const direct = directTools({ loadTools: rawTools, listAccounts: activeAccounts });

function runDirect(userId: string, pins: Record<string, string[]>, call: DirectCall, tool: DirectTool, accounts: DirectAccount[]): Promise<DirectOutcome> {
  const once = async (slug: string, args: Record<string, unknown>, account: string | undefined) => {
    try {
      return await (await getSession(userId, pins)).execute(slug, args, account);
    } catch (e) {
      // A session Composio no longer knows ran nothing: minted again, the call is made once more.
      const status = (e as { status?: unknown } | null)?.status;
      if (status !== 404 && status !== 401) throw e;
      sessions.drop(sessionKey(userId, pins));
      return (await getSession(userId, pins)).execute(slug, args, account);
    }
  };
  return runDirectCall(call, tool, accounts, (slug, args, account) => {
    // The session's execute takes no signal: the expert gets its answer at the deadline all the same.
    const deadline = AbortSignal.timeout(DIRECT_TIMEOUT_MS);
    const late = new Promise<never>((_, reject) => deadline.addEventListener("abort", () => reject(deadline.reason), { once: true }));
    return Promise.race([once(slug, args, account), late]);
  });
}

// Chat d'entreprise: the enterprise instance has no agents row; its agent (`u-…`, header X-Yelema-Profile)
// reaches the apps of ITS member, whom the back office names from the instance token. Unknown agent: no row.
const SEAT_PROFILE = /^u-[a-z0-9]{6}$/;
const seats = memo<TokenRow | null>({ ttlMs: 60_000, ttlOf: (row) => (row ? 60_000 : 10_000), maxEntries: 2000, maxFlightMs: 20_000 });

async function seatRow(token: string, workspace: string | undefined, named: string | null): Promise<TokenRow | Response | null> {
  const profile = named ?? "";
  if (!workspace || !SEAT_PROFILE.test(profile)) return null;
  try {
    return await seats.get(`${hashAppsToken(token)}|${workspace}|${profile}`, async () => {
      try {
        const { user } = await backoffice.seatAppsUser(token, workspace, profile);
        return { agent37_id: profile, workspace_id: workspace, owner_user_id: user };
      } catch (e) {
        if (e instanceof BackofficeError && e.status >= 400 && e.status < 500) return null;
        throw e;
      }
    });
  } catch {
    return errorJson(503, "token lookup unavailable");
  }
}

// A tool call's arguments (an e-mail with its text, a document's content): far under this.
const MAX_REQUEST_BYTES = 8 * 1024 * 1024;
const limit = tokenLimit(600);

async function handle(request: Request): Promise<Response> {
  const started = performance.now();
  // Answered here without Composio: only this relay's own time.
  const answered = () => ({ "cache-control": "no-store", "server-timing": serverTiming(performance.now() - started) });
  const token = /^Bearer\s+(.+)$/i.exec(request.headers.get("authorization") ?? "")?.[1]?.trim();
  if (!token) return errorJson(401, "missing bearer token");
  const wait = limit(token);
  if (wait !== null) return new Response(JSON.stringify({ error: "too many requests" }), { status: 429, headers: { "content-type": "application/json", "retry-after": String(wait) } });
  const bearer = instanceBearer(token);
  if (!bearer) return errorJson(401, "invalid token");

  // The client this address belongs to: the deployment's, or the one of the host that was called.
  let pinned: string | undefined;
  try {
    pinned = await pinnedWorkspaceId();
  } catch (e) {
    // An outage must not look like a revoked token; a host that is no client's has no valid token.
    return e instanceof TenantError && e.status < 500 ? errorJson(401, "invalid token") : errorJson(503, "token lookup unavailable");
  }

  // An enterprise seat names itself (or its profile token names it): no agents row to look up.
  const profile = callerProfile(bearer, request.headers.get("x-yelema-profile"));
  const isSeat = SEAT_PROFILE.test(profile ?? "");
  let found: TokenRow | null = null;
  if (!isSeat) {
    try {
      found = await rowOfHash(bearer.hash);
    } catch {
      // A database outage must not look like a revoked token to the expert.
      return errorJson(503, "token lookup unavailable");
    }
  }
  const row = found ?? (await seatRow(token, pinned, profile));
  if (row instanceof Response) return row;
  if (!row) return errorJson(401, "invalid token");
  // An instance of another client than this address's is not ours to proxy.
  if (pinned && row.workspace_id !== pinned) return errorJson(401, "invalid token");
  const userId = composioUserId(row);
  const seat = found ? null : profile;
  // A profile token is believed once the back office accepted it: a seat's by the seat answer above, any other here.
  let pins: Record<string, string[]>;
  if (bearer.profile && found) {
    const own = await profileTokenAccounts(token, row.workspace_id).catch(() => undefined);
    if (own === undefined) return errorJson(503, "token lookup unavailable");
    if (!own) return errorJson(401, "invalid token");
    pins = pinnedAccounts(own);
  } else pins = await defaultPins(token, row.workspace_id, seat);

  const read = request.method === "POST" ? await boundedBytes(request, MAX_REQUEST_BYTES) : undefined;
  if (read === null) return errorJson(413, "request too large");
  const raw = read?.buffer;
  const text = raw ? new TextDecoder().decode(raw) : "";
  // The bridge reads the expert's own instance: an enterprise seat has no instance of its own here.
  const bridge = text ? bridgeCall(text) : null;
  if (bridge) {
    const answer = found
      ? await runBridgeCall(bridge.args, bridge.id, bridgeDeps(row.agent37_id))
      : bridgeAnswer(bridge.id, { ok: false, message: "Cet outil n'est pas disponible dans le chat d'entreprise." });
    return Response.json(answer, { headers: answered() });
  }
  // Direct tools and path arguments go together: an expert's instance, nothing else.
  const wanted = !!found && !!text && directToolsEnabled(directToolsFlag());
  // A Livrables path given as a file argument is staged first; a file that cannot be: nothing is sent.
  const staged = text ? await stagePathArguments(text, wanted, bridgeDeps(row.agent37_id)) : null;
  if (staged && !staged.ok) return Response.json(staged.answer, { headers: answered() });
  const sent = staged?.text ?? text;
  // An e-mail sent through the client's Gmail or Outlook leaves formatted, never as raw text.
  const formatted = sent ? formatEmailCalls(sent) : null;
  const rewritten = formatted ?? (sent !== text ? sent : null);
  const body = rewritten ? (new TextEncoder().encode(rewritten).buffer as ArrayBuffer) : raw;
  // Asked only when this request can use them; never rejects (no direct tools then).
  const call = wanted ? directCall(rewritten ?? text) : null;
  const own = wanted && (call || isToolsList(text)) ? direct.of(userId) : null;
  const tool = call && own ? (await own).tools.find((t) => t.name === call.name) : undefined;
  if (call && own && tool) {
    const outcome = await runDirect(userId, pins, call, tool, (await own).accounts);
    if (outcome.executed) declareCalls(token, row, body, outcome.httpStatus);
    else console.warn(`[composio-mcp] ${row.agent37_id}: direct ${call.name} refused before execution`);
    return Response.json(outcome.answer, { headers: answered() });
  }
  try {
    const session = await getSession(userId, pins);
    const forwarding = performance.now();
    let upstream = await forward(session, request, body);
    if (upstream.status === 404 || upstream.status === 401) {
      sessions.drop(sessionKey(userId, pins));
      upstream = await forward(await getSession(userId, pins), request, body);
    }
    // Once per request, with the final status: a replay after a stale session is not a second call.
    declareCalls(token, row, body, upstream.status);
    if (upstream.status >= 300 && upstream.status < 400) return errorJson(502, "upstream redirect refused");

    const headers = new Headers({ "server-timing": serverTiming(forwarding - started, performance.now() - forwarding) });
    for (const name of FORWARD_RESPONSE_HEADERS) {
      const value = upstream.headers.get(name);
      if (value) headers.set(name, value);
    }
    // A streamed answer goes out as it comes: never held back to be compressed.
    if (headers.get("content-type")?.includes("text/event-stream")) headers.set("cache-control", "no-cache, no-transform");
    // The tool list gets the bridge (an expert's instance only): read whole, it is a short answer.
    if (found && upstream.ok && isToolsList(text)) {
      const contentType = upstream.headers.get("content-type");
      const listed = addBridgeTool(condenseMetaTools(await upstream.text(), contentType), contentType, wanted);
      return new Response(own ? addDirectTools(listed, contentType, (await own).tools) : listed, { status: upstream.status, headers });
    }
    return new Response(upstream.body, { status: upstream.status, headers });
  } catch (e) {
    console.warn(`[composio-mcp] ${row.agent37_id} proxy failed:`, e instanceof Error ? e.message : e);
    return errorJson(502, "composio upstream unavailable");
  }
}

export { handle as POST, handle as DELETE };

// The optional standalone GET stream (server push) is refused: every MCP client opens it at connect
// and holds it, which would park one serverless function per expert for a channel nothing uses.
// It must stay a clean 405; a stream accepted then closed sends MCP clients into a reconnect loop.
export function GET(): Response {
  return new Response(null, { status: 405, headers: { allow: "POST, DELETE" } });
}
