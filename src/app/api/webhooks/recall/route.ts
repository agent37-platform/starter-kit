import { after } from "next/server";
import { boundedText } from "@/lib/bounded-body";
import { onBotEvent, targetOf } from "@/lib/meetings/bot-webhook";
import { memo } from "@/lib/memo";
import { ID_HEADER, SIGNATURE_HEADER, TIMESTAMP_HEADER, WEBHOOK_MAX_BYTES, parseWebhookEvent, signatureMatches } from "@/lib/recall/webhook";
import { recallWebhookSecret } from "@/lib/runtime-config";
import { asService } from "@/lib/service-call";
import { sharedCacheOn, sharedLayer, vercelRuntimeCache } from "@/lib/shared-cache";

// `POST /api/webhooks/recall` — Recall.ai's events about its bots (`bot.*`, `recording.*`, `transcript.*`), signed
// with the workspace verification secret. One address for every client: the bot's metadata names the meeting.

const delivered = memo<true>({ ttlMs: 30 * 60_000, maxEntries: 5000 });
const seenElsewhere = sharedCacheOn(process.env) ? sharedLayer<true>("recall", 30 * 60, () => vercelRuntimeCache("webhooks")) : null;

const answer = (status: number, body: Record<string, unknown>) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request): Promise<Response> {
  const secret = recallWebhookSecret();
  if (!secret) return answer(503, { error: "not configured" });
  const raw = await boundedText(request, WEBHOOK_MAX_BYTES);
  if (raw === null) return answer(413, { error: "too large" });
  const h = request.headers;
  const headers = { id: h.get(ID_HEADER), timestamp: h.get(TIMESTAMP_HEADER), signature: h.get(SIGNATURE_HEADER) };
  if (!signatureMatches(raw, headers, secret, Date.now())) return answer(401, { error: "invalid signature" });
  const deliveryId = headers.id!;
  // The same delivery again (a retry, a replay): acknowledged, not processed; across functions when the shared cache is on.
  if (delivered.peek(deliveryId) || (await seenElsewhere?.read(`recall:${deliveryId}`))) return answer(200, { ok: true });
  delivered.put(deliveryId, true);
  if (seenElsewhere) after(() => seenElsewhere.write(`recall:${deliveryId}`, true));
  const event = parseWebhookEvent(raw);
  const target = event ? targetOf(event.attributes) : null;
  if (!event || !target) return answer(200, { ok: true });
  after(() => asService("recall-webhook", () => onBotEvent("recall", target, event.event, event.botId)));
  return answer(200, { ok: true });
}

export const maxDuration = 800;
