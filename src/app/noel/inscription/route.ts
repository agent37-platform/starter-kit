import { answerOpening } from "@/app/api/auth/_shared";
import { backoffice } from "@/lib/backoffice";
import { boundedText } from "@/lib/bounded-body";
import { checkRegistration } from "@/lib/coffret";
import { guardSignIn, joinFailure, jsonObject, openWithFirstName } from "@/lib/coffret-server";
import { ipOf, noStore } from "@/lib/guest-session";
import { json } from "@/lib/http";

// `POST /noel/inscription` — la personne s'inscrit au scan : la session de son entreprise s'ouvre, son lien part par e-mail.
export async function POST(request: Request) {
  const refused = guardSignIn(request);
  if (refused) return refused;
  try {
    const checked = checkRegistration(jsonObject(await boundedText(request, 2_048)));
    if (!checked.ok) return noStore(json({ error: { code: "invalid_field", field: checked.field, message: checked.message } }, 422));
    return await answerOpening(await openWithFirstName(() => backoffice.noelJoin(checked.value, ipOf(request))), request);
  } catch (e) {
    return joinFailure(e);
  }
}
