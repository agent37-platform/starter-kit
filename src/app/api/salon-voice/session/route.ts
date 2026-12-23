import { waitUntil } from "@vercel/functions";
import { instanceFetch } from "@/lib/agent37";
import { cartesiaAccessToken } from "@/lib/cartesia/client";
import { MeetingBotError } from "@/lib/meetings/bots";
import { oncePer } from "@/lib/once-per";
import { profileQuery } from "@/lib/profile-id";
import { asService } from "@/lib/service-call";
import { botLimit, voiceAnswer, voiceRequest } from "@/lib/salon-calls/voice-route";
import type { VoicePass } from "@/lib/salon-calls/voice-pass";

// `POST /api/salon-voice/session` `{ p }` — a Cartesia access token for the voice page of one Expert's bot: speech
// to text and text to speech only, for ten minutes. The page asks for one as the bot comes in and every few minutes:
// the Expert's instance is woken then too (it sleeps after 30 idle minutes), so a question does not wait for it.
// Public like the page; only an intact pass before its end and not taken back gets one, from this site's own page,
// a few per minute per bot. The Cartesia key stays here.

const MAX_BODY = 20_000;
const WAKE_TIMEOUT_MS = 180_000;
const perBot = botLimit("salon-voice-session", 6, 60_000);
const wakeDue = oncePer(5 * 60_000);

/** One light read of the Expert's sessions, which wakes a sleeping instance; failures are logged only. */
async function wake(pass: VoicePass): Promise<void> {
  try {
    const res = await asService("salon-voice", () =>
      instanceFetch(pass.instance, `/v1/sessions${profileQuery(pass.profile)}`, { headers: { "X-Yelema-User": pass.user }, signal: AbortSignal.timeout(WAKE_TIMEOUT_MS) }),
    );
    await res.body?.cancel().catch(() => undefined);
    if (!res.ok) console.error(`[salon-voice] wake ${pass.instance}: ${res.status}`);
  } catch (e) {
    console.error(`[salon-voice] wake ${pass.instance}:`, e instanceof Error ? e.message : e);
  }
}

export async function POST(request: Request): Promise<Response> {
  const req = await voiceRequest(request, MAX_BODY);
  if (req instanceof Response) return req;
  const limited = await perBot(req.pass, req.now);
  if (limited) return limited;
  if (wakeDue(req.pass.instance, req.now)) waitUntil(wake(req.pass));
  try {
    return voiceAnswer(200, { token: await cartesiaAccessToken() });
  } catch (e) {
    console.error("[salon-voice] token:", e instanceof Error ? e.message : e);
    return voiceAnswer(e instanceof MeetingBotError && e.kind === "busy" ? 429 : 502, { error: "unavailable" });
  }
}

export const runtime = "nodejs";
export const maxDuration = 200;
