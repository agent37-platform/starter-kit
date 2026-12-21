import { canonicalCode } from "@/lib/coffret";
import { backoffice } from "@/lib/backoffice";
import { cardFailure, guardCard } from "@/lib/coffret-server";
import { ipOf } from "@/lib/guest-session";
import { openingStep } from "@/lib/signin-steps";
import { answerOpening } from "@/app/api/auth/_shared";

// `POST /noel/c/<code>/session` — l'espace prêt, la session ouverte par la carte (inscription directe, dans l'heure),
// gardée comme à la connexion. 409 `not_ready` : attendre ; `sign_in_by_email` : le lien reçu par e-mail.
export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const refused = guardCard(request, code, "session");
  if (refused) return refused;
  const token = canonicalCode(code) as string;
  try {
    return await answerOpening(await openingStep(() => backoffice.noelSession(token, ipOf(request))), request);
  } catch (e) {
    return cardFailure(e);
  }
}
