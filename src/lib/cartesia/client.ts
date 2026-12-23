import "server-only";
import { withTimeout } from "@/lib/fetch-timeout";
import { MeetingBotError, type MeetingBotFailure } from "@/lib/meetings/bots";
import type { MiaExpert } from "@/lib/meetstream/mia";
import { memo } from "@/lib/memo";
import { cartesiaApiKey, cartesiaVoice } from "@/lib/runtime-config";
import { CARTESIA_BASE, CARTESIA_SPEECH, CARTESIA_VERSION, isVoiceId, parseAccessToken, pickVoice, voiceGender } from "./speech";

// Cartesia's API (server-only): the voice of an Expert, and the short-lived access token a voice page transcribes
// and speaks with. The key never leaves this server.

const TIMEOUT_MS = 15_000;
const MAX_BODY_BYTES = 2 * 1024 * 1024;

const failureOf = (status: number): MeetingBotFailure => (status === 429 ? "busy" : status === 400 || status === 404 || status === 422 ? "refused" : "unavailable");

async function request(path: string, init: RequestInit = {}): Promise<Response> {
  const key = cartesiaApiKey();
  if (!key) throw new MeetingBotError("unavailable", "CARTESIA_API_KEY is not set");
  try {
    return await fetch(
      `${CARTESIA_BASE}${path}`,
      withTimeout(
        {
          ...init,
          headers: {
            "X-API-Key": key,
            Authorization: `Bearer ${key}`,
            "Cartesia-Version": CARTESIA_VERSION,
            Accept: "application/json",
            ...(init.body ? { "Content-Type": "application/json" } : {}),
          },
          cache: "no-store",
          redirect: "error",
        },
        TIMEOUT_MS,
      ),
    );
  } catch (e) {
    throw new MeetingBotError("unavailable", `Cartesia ${path}: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** The answer's JSON; a refusal throws with Cartesia's text, for the log only. */
async function answer(res: Response, path: string): Promise<unknown> {
  const body = await res.text();
  if (!res.ok) throw new MeetingBotError(failureOf(res.status), `Cartesia ${path}: ${res.status} ${body.slice(0, 500)}`);
  if (body.length > MAX_BODY_BYTES) throw new MeetingBotError("unavailable", `Cartesia ${path}: oversized answer`);
  try {
    return body ? JSON.parse(body) : null;
  } catch {
    throw new MeetingBotError("unavailable", `Cartesia ${path}: unreadable answer`);
  }
}

const voices = memo<string>({ ttlMs: 6 * 60 * 60_000, maxEntries: 4 });

/** The voice of an Expert of this pronoun: the deployment's (`CARTESIA_VOICE_ELLE` / `_IL`), else the first French one Cartesia lists. */
export function cartesiaVoiceFor(pronoun: MiaExpert["pronoun"]): Promise<string> {
  const configured = cartesiaVoice(pronoun);
  if (configured) {
    if (!isVoiceId(configured)) return Promise.reject(new MeetingBotError("unavailable", "CARTESIA_VOICE_ELLE / CARTESIA_VOICE_IL is not a Cartesia voice id"));
    return Promise.resolve(configured);
  }
  const gender = voiceGender(pronoun);
  return voices.get(gender, async () => {
    const path = `/voices?language=fr&gender=${gender}&limit=100`;
    const voice = pickVoice(await answer(await request(path), path));
    if (!voice) throw new MeetingBotError("unavailable", `Cartesia: no French ${gender} voice`);
    return voice;
  });
}

/** An access token for one voice page: speech to text and text to speech only, for `CARTESIA_SPEECH.tokenS` seconds. */
export async function cartesiaAccessToken(): Promise<string> {
  const path = "/access-token";
  const body = JSON.stringify({ grants: { stt: true, tts: true }, expires_in: CARTESIA_SPEECH.tokenS });
  const token = parseAccessToken(await answer(await request(path, { method: "POST", body }), path));
  if (!token) throw new MeetingBotError("unavailable", "Cartesia /access-token: no token");
  return token;
}
