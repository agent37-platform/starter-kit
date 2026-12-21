import { backoffice } from "@/lib/backoffice";
import { boundedText } from "@/lib/bounded-body";
import { checkReturning } from "@/lib/coffret";
import { companyFailure, guardSignIn, jsonObject, openWithFirstName } from "@/lib/coffret-server";
import { ipOf, noStore } from "@/lib/guest-session";
import { json } from "@/lib/http";
import { answerOpening } from "@/app/api/auth/_shared";

// `POST /noel/entrer { lastName, company } | { email }` — « Se connecter » : le nom et l'entreprise, ou l'e-mail d'un inscrit, ouvrent la session.
// 409 `not_registered` (personne à ce nom), `not_ready` (pose en cours), 425 `not_open` : la page affiche la phrase du back-office.
export async function POST(request: Request) {
  const refused = guardSignIn(request);
  if (refused) return refused;
  try {
    const checked = checkReturning(jsonObject(await boundedText(request, 1_024)));
    if (!checked.ok) return noStore(json({ error: { code: "invalid_field", field: checked.field, message: checked.message } }, 422));
    return await answerOpening(await openWithFirstName(() => backoffice.noelEnter(checked.value, ipOf(request))), request);
  } catch (e) {
    return companyFailure(e);
  }
}
