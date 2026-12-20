import { backoffice } from "@/lib/backoffice";
import { handleError, json } from "@/lib/http";
import { logoChanged } from "../../workspace/_principal";
import { mailToken as sessionToken, noStore } from "../../mail/_session";

// `POST /api/noel/logo` — le compte d'une entreprise du coffret pose SON logo (multipart, champ `file`), relayé tel quel :
// le back-office vérifie le compte, le type réel et la taille (1 Mo). Jamais `/api/workspace/logo` : l'espace est partagé.
export async function POST(request: Request) {
  try {
    const t = await sessionToken();
    return noStore(json(await logoChanged(t, await backoffice.uploadCoffretLogo(t, await request.formData()))));
  } catch (e) {
    return handleError(e);
  }
}
