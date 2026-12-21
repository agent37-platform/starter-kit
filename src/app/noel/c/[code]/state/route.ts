import { backoffice } from "@/lib/backoffice";
import { canonicalCode, cardView } from "@/lib/coffret";
import { cardFailure, guardCard } from "@/lib/coffret-server";
import { ipOf, noStore } from "@/lib/guest-session";
import { json } from "@/lib/http";

// `GET /noel/c/<code>/state` — où en est la carte (l'attente la relit toutes les 2 s).
export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const refused = guardCard(request, code, "read");
  if (refused) return refused;
  const token = canonicalCode(code) as string;
  try {
    return noStore(json(cardView(await backoffice.noelCard(token, ipOf(request)))));
  } catch (e) {
    return cardFailure(e);
  }
}
