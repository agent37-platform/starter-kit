import { randomBytes } from "node:crypto";
import { resolverToken } from "@/lib/runtime-config";
import { voicePageCsp, voicePageHtml, VOICE_PAGE_OVER } from "@/lib/salon-calls/voice-page";
import { openVoicePass, voicePassKey } from "@/lib/salon-calls/voice-pass";
import { voiceRevoked } from "@/lib/salon-calls/voice-revocation";

// `GET /api/salon-voice?p=` — the page a Recall bot shows as its camera in a salon call: the Expert's picture and its
// voice. Public (the bot's browser has no session): only an intact pass before its end and not taken back opens it;
// otherwise the bot shows an empty frame.

const headers = (extra: Record<string, string>) => ({
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
  ...extra,
});

export async function GET(request: Request): Promise<Response> {
  const key = voicePassKey(resolverToken());
  const raw = new URL(request.url).searchParams.get("p");
  const now = Date.now();
  const pass = key ? openVoicePass(key, raw, now) : null;
  if (!pass || !raw || (await voiceRevoked(pass.call, pass.profile, now))) {
    return new Response(VOICE_PAGE_OVER, { status: 410, headers: headers({ "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'" }) });
  }
  const nonce = randomBytes(16).toString("base64");
  return new Response(voicePageHtml({ name: pass.name, photo: pass.photo, pass: raw, nonce, voice: pass.voice, words: pass.words }), {
    headers: headers({ "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": voicePageCsp(nonce, pass.photo) }),
  });
}

export const runtime = "nodejs";
