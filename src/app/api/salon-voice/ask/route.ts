import { instanceFetch } from "@/lib/agent37";
import { asService } from "@/lib/service-call";
import { botLimit, voiceAnswer, voiceRequest } from "@/lib/salon-calls/voice-route";
import { parseAsk, spokenStream, voiceSessionId, voiceTurnInput } from "@/lib/salon-calls/voice-turn";

// `POST /api/salon-voice/ask` `{ p, text, context }` — what was said to an Expert in a salon call on Recall, sent to
// that Expert on its instance (one conversation per call, short reasoning), and its answer streamed back as it is
// written: one JSON line per piece of words to read aloud (`{ t }`), then `{ end }` (`ok` false when the turn failed
// or called a tool). Public like the voice page; only an intact pass before its end and not taken back is heard,
// from this site's own page, a few per minute per bot. The pass names the instance, the profile and the member:
// nothing in the request does.

const MAX_BODY = 20_000;
const TURN_TIMEOUT_MS = 170_000;
const perBot = botLimit("salon-voice-ask", 10, 60_000);

export async function POST(request: Request): Promise<Response> {
  const req = await voiceRequest(request, MAX_BODY);
  if (req instanceof Response) return req;
  const ask = parseAsk(req.body);
  if (!ask) return voiceAnswer(400, { error: "invalid request" });
  const limited = await perBot(req.pass, req.now);
  if (limited) return limited;
  const { pass } = req;
  const where = `${pass.instance}/${pass.profile}`;
  try {
    const res = await asService("salon-voice", () =>
      instanceFetch(pass.instance, "/v1/responses", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "text/event-stream", "X-Yelema-User": pass.user },
        body: JSON.stringify({
          input: voiceTurnInput(pass.vars, ask.question, ask.context),
          session_id: voiceSessionId(pass.call, pass.instance, pass.profile),
          stream: true,
          reasoning_effort: "low",
          profile: pass.profile,
        }),
        signal: AbortSignal.timeout(TURN_TIMEOUT_MS),
      }),
    );
    if (res.status === 409) {
      await res.body?.cancel().catch(() => undefined);
      return voiceAnswer(429, { error: "busy" }, { "Retry-After": "5" });
    }
    if (!res.ok || !res.body) {
      await res.body?.cancel().catch(() => undefined);
      console.error(`[salon-voice] turn on ${where}: ${res.status}`);
      return voiceAnswer(502, { error: "unavailable" });
    }
    return new Response(spokenStream(res.body, (why) => console.error(`[salon-voice] turn on ${where}: ${why}`)), {
      headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
    });
  } catch (e) {
    console.error(`[salon-voice] turn on ${where}:`, e instanceof Error ? e.message : e);
    return voiceAnswer(502, { error: "unavailable" });
  }
}

export const runtime = "nodejs";
export const maxDuration = 180;
