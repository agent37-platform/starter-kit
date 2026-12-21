import { requireBackofficeToken } from "@/lib/auth";
import { backoffice } from "@/lib/backoffice";
import { memberCards } from "@/lib/coffret";
import { handleError, noStore } from "@/lib/http";

// `GET /api/noel/cards` — les cartes de coffret du membre connecté (vide pour tout autre membre).
export async function GET() {
  try {
    return noStore({ data: memberCards(await backoffice.noelCards(await requireBackofficeToken("Le coffret n’est pas disponible ici."))) });
  } catch (e) {
    return handleError(e);
  }
}
