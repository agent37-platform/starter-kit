import { backoffice } from "@/lib/backoffice";
import { ApiError, handleError } from "@/lib/http";
import { callHeaders } from "@/lib/voice";
import { noStore, signalingBody, voiceToken } from "../_shared";

// `GET /api/voice/calls?expert=` — the member's past calls with that expert, each with its subject.
// `POST /api/voice/calls` — the SDK's "connect": opens the call with the expert, language and voice
// the browser names in X-Yelema-*. The SDK's agent_id is ignored by the back office.
export async function POST(request: Request) {
  try {
    const headers = callHeaders(request.headers);
    if (!headers) throw new ApiError(400, "bad_request", "Cette demande n’a pas pu être traitée.");
    return noStore(await backoffice.voiceStart(await voiceToken(), headers, await signalingBody(request)));
  } catch (e) {
    return handleError(e);
  }
}

export async function GET(request: Request) {
  try {
    const expert = new URL(request.url).searchParams.get("expert");
    // Every call: a short empty one is hidden from the lists only (lib/call-filter), so a call card or a link still finds it.
    return noStore({ items: await backoffice.voiceCalls(await voiceToken(), expert && /^[a-z0-9][a-z0-9_-]{0,63}$/.test(expert) ? expert : null) });
  } catch (e) {
    return handleError(e);
  }
}
