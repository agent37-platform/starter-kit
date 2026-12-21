import { backoffice } from "@/lib/backoffice";
import { cardFailure, guardSignIn } from "@/lib/coffret-server";
import { ipOf, noStore } from "@/lib/guest-session";
import { apiError, json } from "@/lib/http";

// `POST /noel/confirmer/<lien>/valider` — confirme l'inscription et rend les 6 codes (rejouable).
export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const refused = guardSignIn(request);
  if (refused) return refused;
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return noStore(apiError("Lien invalide.", 404, "not_found"));
  try {
    return noStore(json(await backoffice.noelConfirm(token, ipOf(request))));
  } catch (e) {
    return cardFailure(e);
  }
}
