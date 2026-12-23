// Recall.ai's webhooks: the signature of a delivery (workspace verification secret, `webhook-*` headers) and the
// bot an event is about. Pure: tested.
import { createHmac, timingSafeEqual } from "node:crypto";

export const WEBHOOK_MAX_BYTES = 256 * 1024;
export const ID_HEADER = "webhook-id";
export const TIMESTAMP_HEADER = "webhook-timestamp";
export const SIGNATURE_HEADER = "webhook-signature";

/** A delivery signed more than this away from now is refused. */
export const TOLERANCE_S = 5 * 60;

const SECRET = /^whsec_([A-Za-z0-9+/]+={0,2})$/;
const DELIVERY_ID = /^[A-Za-z0-9_-]{1,128}$/;
const TIMESTAMP = /^\d{1,12}$/;
const V1 = /^v1,([A-Za-z0-9+/]+={0,2})$/;

export interface SignedHeaders {
  id: string | null;
  timestamp: string | null;
  signature: string | null;
}

/**
 * True when one `v1,` signature of `webhook-signature` is the HMAC-SHA256, keyed by the secret's base64 part, of
 * `<webhook-id>.<webhook-timestamp>.<body>`, and the timestamp is within `TOLERANCE_S` of `nowMs`.
 */
export function signatureMatches(rawBody: string, headers: SignedHeaders, secret: string, nowMs: number): boolean {
  const key = SECRET.exec(secret.trim())?.[1];
  const { id, timestamp, signature } = headers;
  if (!key || !id || !DELIVERY_ID.test(id) || !timestamp || !TIMESTAMP.test(timestamp) || !signature) return false;
  if (Math.abs(nowMs / 1000 - Number(timestamp)) > TOLERANCE_S) return false;
  const expected = createHmac("sha256", Buffer.from(key, "base64")).update(`${id}.${timestamp}.${rawBody}`, "utf8").digest();
  return signature
    .split(" ")
    .map((part) => V1.exec(part)?.[1])
    .some((given) => {
      if (!given) return false;
      const received = Buffer.from(given, "base64");
      return received.length === expected.length && timingSafeEqual(received, expected);
    });
}

export interface WebhookEvent {
  event: string;
  botId: string;
  attributes: Record<string, string>;
}

/** A `bot.*`, `recording.*` or `transcript.*` event: its name, its bot and the bot's metadata; null for any other. */
export function parseWebhookEvent(rawBody: string): WebhookEvent | null {
  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return null;
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const { event, data } = body as Record<string, unknown>;
  if (typeof event !== "string" || !/^(bot|recording|transcript)\./.test(event)) return null;
  const bot = data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>).bot : null;
  if (!bot || typeof bot !== "object" || Array.isArray(bot)) return null;
  const { id, metadata } = bot as Record<string, unknown>;
  if (typeof id !== "string") return null;
  const attributes =
    metadata && typeof metadata === "object" && !Array.isArray(metadata)
      ? Object.fromEntries(Object.entries(metadata).filter((e): e is [string, string] => typeof e[1] === "string"))
      : {};
  return { event, botId: id, attributes };
}
