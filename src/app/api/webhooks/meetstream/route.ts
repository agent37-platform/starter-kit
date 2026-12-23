import { createHash } from "node:crypto";
import { after } from "next/server";
import { boundedText } from "@/lib/bounded-body";
import { onBotEvent, targetOf } from "@/lib/meetings/bot-webhook";
import { memo } from "@/lib/memo";
import { SIGNATURE_HEADER, WEBHOOK_MAX_BYTES, parseWebhookEvent, signatureMatches } from "@/lib/meetstream/webhook";
import { meetstreamWebhookSecret } from "@/lib/runtime-config";
import { asService } from "@/lib/service-call";
import { sharedCacheOn, sharedLayer, vercelRuntimeCache } from "@/lib/shared-cache";

const delivered = memo<true>({ ttlMs: 30 * 60_000, maxEntries: 5000 });
const seenElsewhere = sharedCacheOn(process.env) ? sharedLayer<true>("meetstream", 30 * 60, () => vercelRuntimeCache("webhooks")) : null;

const answer = (status: number, body: Record<string, unknown>) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request): Promise<Response> {
  const secret = meetstreamWebhookSecret();
  if (!secret) return answer(503, { error: "not configured" });
  const raw = await boundedText(request, WEBHOOK_MAX_BYTES);
  if (raw === null) return answer(413, { error: "too large" });
  if (!signatureMatches(raw, request.headers.get(SIGNATURE_HEADER), secret)) return answer(401, { error: "invalid signature" });
  const digest = createHash("sha256").update(raw).digest("hex");
  // The same delivery again (a retry, a replay): acknowledged, not processed; across functions when the shared cache is on.
  if (delivered.peek(digest) || (await seenElsewhere?.read(`meetstream:${digest}`))) return answer(200, { ok: true });
  delivered.put(digest, true);
  if (seenElsewhere) after(() => seenElsewhere.write(`meetstream:${digest}`, true));
  const event = parseWebhookEvent(raw);
  const target = event ? targetOf(event.attributes) : null;
  if (!event || !target) return answer(200, { ok: true });
  after(() => asService("meetstream-webhook", () => onBotEvent("meetstream", target, event.event, event.botId)));
  return answer(200, { ok: true });
}

export const maxDuration = 800;
