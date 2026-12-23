import "server-only";
import { boundedText } from "@/lib/bounded-body";
import { rateWindow, sameOriginPost, sharedWindow } from "@/lib/guest-access";
import { deployVersion, resolverToken } from "@/lib/runtime-config";
import { sharedCacheOn, sharedLayer, vercelRuntimeCache } from "@/lib/shared-cache";
import { openVoicePass, voicePassKey, type VoicePass } from "./voice-pass";
import { voiceRevoked } from "./voice-revocation";

// What the voice page's public routes check first: a JSON request from this site's own page, a bounded body, an
// intact pass before its end and not taken back, then each route's limit per bot. They are reached without a
// session; the pass is the only key.

export const voiceAnswer = (status: number, body: Record<string, unknown>, headers: Record<string, string> = {}): Response =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...headers } });

export interface VoiceRequest {
  pass: VoicePass;
  body: Record<string, unknown>;
  now: number;
}

/** The pass and body of a voice page's request; otherwise the answer to send (403, 404, 400, 413, 410). */
export async function voiceRequest(request: Request, maxBody: number): Promise<VoiceRequest | Response> {
  if (!sameOriginPost(request.headers)) return voiceAnswer(403, { error: "forbidden" });
  const key = voicePassKey(resolverToken());
  if (!key) return voiceAnswer(404, { error: "not available" });
  const raw = await boundedText(request, maxBody);
  if (raw === null) return voiceAnswer(413, { error: "too large" });
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return voiceAnswer(400, { error: "invalid request" });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return voiceAnswer(400, { error: "invalid request" });
  const now = Date.now();
  const pass = openVoicePass(key, (body as { p?: unknown }).p, now);
  if (!pass || (await voiceRevoked(pass.call, pass.profile, now))) return voiceAnswer(410, { error: "gone" });
  return { pass, body: body as Record<string, unknown>, now };
}

/** The key of one Expert's bot in one call, for the limits. */
export const botKey = (pass: VoicePass): string => `${pass.call}:${pass.instance}:${pass.profile}`;

/**
 * A limit of `limit` requests per `windowMs` for each Expert's bot, in this server instance and, when switched on,
 * across the instances (`name` labels its entries): a 429 with `Retry-After` once it is passed, else null.
 */
export function botLimit(name: string, limit: number, windowMs: number): (pass: VoicePass, nowMs: number) => Promise<Response | null> {
  const here = rateWindow(limit, windowMs);
  const store = sharedCacheOn(process.env) ? sharedLayer<{ n: number; until: number }>(name, Math.ceil(windowMs / 1000), () => vercelRuntimeCache(deployVersion())) : null;
  const across = store ? sharedWindow(store, limit, windowMs) : null;
  const refused = (retryAfter: number) => voiceAnswer(429, { error: "rate limited" }, { "Retry-After": String(retryAfter) });
  return async (pass, nowMs) => {
    const mine = here(botKey(pass), nowMs);
    if (!mine.ok) return refused(mine.retryAfter);
    const theirs = across ? await across(botKey(pass), nowMs) : null;
    return theirs && !theirs.ok ? refused(theirs.retryAfter) : null;
  };
}
