// Cartesia for the Experts of a salon call on Recall: speech to text and text to speech only. The Expert who answers
// is the Yelema Expert on its instance; Cartesia transcribes the meeting and reads the answer in the Expert's voice.
// Pure: tested.
import type { MiaExpert } from "../meetstream/mia.ts";

export const CARTESIA_BASE = "https://api.cartesia.ai";
export const CARTESIA_VERSION = "2026-08-14";

/** The models of the voice page, its audio rate, and how long an access token lasts. */
export const CARTESIA_SPEECH = {
  stt: "ink-2",
  tts: "sonic-3",
  rate: 16_000,
  tokenS: 600,
} as const;

const MAX_VOICES = 500;
const MAX_TOKEN = 4096;
const VOICE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Raw = Record<string, unknown>;
const isObject = (v: unknown): v is Raw => !!v && typeof v === "object" && !Array.isArray(v);

export const isVoiceId = (v: unknown): v is string => typeof v === "string" && VOICE_ID.test(v);

/** The voice gender Cartesia lists for an Expert's pronoun. */
export const voiceGender = (pronoun: MiaExpert["pronoun"]): "feminine" | "masculine" => (pronoun === "elle" ? "feminine" : "masculine");

/**
 * `GET /voices?language=fr&gender=`: the first active French voice whose first accent is a native fr-FR one, else
 * the first active voice whose first accent is French; null when there is none.
 */
export function pickVoice(body: unknown): string | null {
  const voices = isObject(body) && Array.isArray(body.data) ? body.data.slice(0, MAX_VOICES).filter(isObject) : [];
  const usable = voices.filter((v) => isVoiceId(v.id) && (v.status === undefined || v.status === "active") && v.language === "fr");
  const firstAccent = (v: Raw): Raw | null => (Array.isArray(v.accents) && isObject(v.accents[0]) ? v.accents[0] : null);
  const native = usable.find((v) => firstAccent(v)?.locale === "fr-FR" && firstAccent(v)?.is_native !== false);
  const french = native ?? usable.find((v) => String(firstAccent(v)?.locale ?? "").startsWith("fr-"));
  return french ? (french.id as string) : null;
}

/** `POST /access-token`'s token: one string without spaces, bounded; null for anything else. */
export function parseAccessToken(body: unknown): string | null {
  const token = isObject(body) ? body.token : null;
  return typeof token === "string" && token.length > 0 && token.length <= MAX_TOKEN && /^[\x21-\x7e]+$/.test(token) ? token : null;
}
