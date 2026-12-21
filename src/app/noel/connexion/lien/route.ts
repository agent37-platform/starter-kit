import { answerOpening } from "@/app/api/auth/_shared";
import { backoffice } from "@/lib/backoffice";
import { cardFailure, guardSignIn, jsonObject } from "@/lib/coffret-server";
import { ipOf } from "@/lib/guest-session";
import { boundedText } from "@/lib/bounded-body";
import { openingStep } from "@/lib/signin-steps";

// `POST /noel/connexion/lien { tokenHash, type }` — le lien reçu par e-mail ouvre la session, gardée comme à la connexion.
// En POST depuis la page : un aperçu de lien (antivirus de messagerie) qui ouvre l'adresse ne le consomme pas.
export async function POST(request: Request) {
  const refused = guardSignIn(request);
  if (refused) return refused;
  try {
    const input = jsonObject(await boundedText(request, 2_048));
    const tokenHash = typeof input.tokenHash === "string" ? input.tokenHash.slice(0, 200) : "";
    const type = typeof input.type === "string" ? input.type.slice(0, 20) : "";
    return await answerOpening(await openingStep(() => backoffice.noelVerify(tokenHash, type, ipOf(request))), request);
  } catch (e) {
    return cardFailure(e);
  }
}
