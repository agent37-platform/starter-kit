import { backoffice } from "@/lib/backoffice";
import { boundedText } from "@/lib/bounded-body";
import { ApiError, handleError } from "@/lib/http";
import { speakRequest } from "@/lib/speak";
import { voiceToken } from "../_shared";

// `POST /api/voice/speak` — « Écouter » : the back office reads the answer aloud (it holds the voice
// service's key) and the MP3 is piped back, never kept.
export const maxDuration = 120;

// The back office reads 20 000 characters at most; JSON escaping can double a text.
const MAX_BYTES = 96 * 1024;

export async function POST(request: Request) {
  try {
    const token = await voiceToken();
    const raw = await boundedText(request, MAX_BYTES);
    if (raw === null) throw new ApiError(413, "too_large", "Cette réponse est trop longue pour être lue.");
    const body = speakRequest(raw);
    if (!body) throw new ApiError(400, "bad_request", "Rien à lire.");
    const upstream = await backoffice.voiceSpeak(token, body);
    return new Response(upstream.body, {
      headers: { "Content-Type": "audio/mpeg", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
    });
  } catch (e) {
    return handleError(e);
  }
}
