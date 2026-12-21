import { backoffice } from "@/lib/backoffice";
import { cardFailure, guardSignIn, jsonObject } from "@/lib/coffret-server";
import { ipOf, noStore } from "@/lib/guest-session";
import { boundedText } from "@/lib/bounded-body";
import { json } from "@/lib/http";

// `POST /noel/connexion/email { email }` — un lien de connexion part si l'adresse porte une carte ; même réponse sinon.
export async function POST(request: Request) {
  const refused = guardSignIn(request);
  if (refused) return refused;
  try {
    const input = jsonObject(await boundedText(request, 2_048));
    await backoffice.noelSignIn(typeof input.email === "string" ? input.email.slice(0, 260) : "", ipOf(request));
    return noStore(json({ ok: true }));
  } catch (e) {
    return cardFailure(e);
  }
}
