// The pass of an Expert's voice page in a salon call on Recall: what the page's address carries, sealed with
// AES-256-GCM under a key derived from the resolver token (its own, apart from the call ticket's). It names the
// Expert on its instance (instance, profile, the member it acts for), its voice and the words that call it, the
// values of the call's context, its name and picture, the call, and an end: past it, or altered, it opens to
// nothing. Pure: tested.
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { isVoiceId } from "../cartesia/speech.ts";

const AAD = Buffer.from("yelema-salon-voice-v2");
const INSTANCE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const PROFILE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const USER = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const VAR_NAME = /^\w{1,64}$/;
const MAX_VARS = 20;
const MAX_VAR = 500;
const MAX_WORDS = 5;
const MAX_WORD = 60;
const MAX_NAME = 80;
const MAX_PHOTO = 2048;
const MAX_CALL = 64;
/** The longest sealed pass, in characters. */
export const MAX_VOICE_PASS = 16_384;

export interface VoicePass {
  /** The Expert's instance (Agent37 id). */
  instance: string;
  /** The Expert's Hermes profile on it. */
  profile: string;
  /** The member the instance's turns are made for (`X-Yelema-User`). */
  user: string;
  /** Cartesia voice id. */
  voice: string;
  /** What, said in the meeting, calls the Expert: its name. */
  words: string[];
  /** The call's context: the values of `miaParams`. */
  vars: Record<string, string>;
  /** The Expert's name. */
  name: string;
  /** The Expert's picture (https); null without one. */
  photo: string | null;
  /** The call it belongs to. */
  call: string;
  /** End of validity, in ms. */
  exp: number;
}

/** The pass key; null without a resolver token of 16 characters at least. */
export function voicePassKey(secret: string | undefined): Buffer | null {
  const s = secret?.trim();
  return s && s.length >= 16 ? Buffer.from(hkdfSync("sha256", s, "yelema", "salon-voice-v1", 32)) : null;
}

const str = (v: unknown, max: number): v is string => typeof v === "string" && v.length > 0 && v.length <= max;
const shaped = (v: unknown, re: RegExp): v is string => typeof v === "string" && re.test(v);

function varsOf(v: unknown): Record<string, string> | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const entries = Object.entries(v as Record<string, unknown>);
  if (entries.length > MAX_VARS) return null;
  if (!entries.every(([k, value]) => VAR_NAME.test(k) && typeof value === "string" && value.length <= MAX_VAR)) return null;
  return Object.fromEntries(entries) as Record<string, string>;
}

function wordsOf(v: unknown): string[] | null {
  if (!Array.isArray(v) || v.length === 0 || v.length > MAX_WORDS) return null;
  return v.every((w) => str(w, MAX_WORD) && w.trim().length > 0) ? (v as string[]) : null;
}

/** The pass if every field is within its bounds; null otherwise. */
function checked(p: Record<string, unknown>): VoicePass | null {
  if (!shaped(p.instance, INSTANCE) || !shaped(p.profile, PROFILE) || !shaped(p.user, USER) || !isVoiceId(p.voice)) return null;
  if (!str(p.name, MAX_NAME * 4) || Array.from(p.name).length > MAX_NAME || !str(p.call, MAX_CALL)) return null;
  if (p.photo !== null && !(str(p.photo, MAX_PHOTO) && p.photo.startsWith("https://"))) return null;
  if (typeof p.exp !== "number" || !Number.isFinite(p.exp)) return null;
  const vars = varsOf(p.vars);
  const words = wordsOf(p.words);
  if (!vars || !words) return null;
  return { instance: p.instance, profile: p.profile, user: p.user, voice: p.voice, words, vars, name: p.name, photo: p.photo as string | null, call: p.call, exp: p.exp };
}

/** Seals a pass; throws if it is out of bounds, since it could then never be opened. */
export function sealVoicePass(key: Buffer, pass: VoicePass): string {
  const valid = checked({ ...pass });
  if (!valid) throw new Error("voice pass out of bounds");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv).setAAD(AAD);
  const body = Buffer.concat([cipher.update(JSON.stringify({ v: 2, ...valid }), "utf8"), cipher.final()]);
  const sealed = Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
  if (sealed.length > MAX_VOICE_PASS) throw new Error("voice pass too long");
  return sealed;
}

/** The pass when intact and before its end; null for anything else. */
export function openVoicePass(key: Buffer, raw: unknown, nowMs: number): VoicePass | null {
  if (typeof raw !== "string" || raw.length > MAX_VOICE_PASS || !/^[A-Za-z0-9_-]+$/.test(raw)) return null;
  try {
    const buf = Buffer.from(raw, "base64url");
    if (buf.length < 29) return null;
    const decipher = createDecipheriv("aes-256-gcm", key, buf.subarray(0, 12)).setAAD(AAD);
    decipher.setAuthTag(buf.subarray(12, 28));
    const p = JSON.parse(Buffer.concat([decipher.update(buf.subarray(28)), decipher.final()]).toString("utf8")) as Record<string, unknown>;
    if (p.v !== 2) return null;
    const pass = checked(p);
    return pass && pass.exp > nowMs ? pass : null;
  } catch {
    return null;
  }
}
