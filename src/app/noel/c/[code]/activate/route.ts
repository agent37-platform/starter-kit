import { backoffice } from "@/lib/backoffice";
import { activatedView, canonicalCode } from "@/lib/coffret";
import { cardFailure, guardCard } from "@/lib/coffret-server";
import { ipOf, noStore } from "@/lib/guest-session";
import { json } from "@/lib/http";

// `POST /noel/c/<code>/activate` — ouvre l'accès de ce code, sans rien demander (une fois ; rejouable).
export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const refused = guardCard(request, code, "activate");
  if (refused) return refused;
  try {
    return noStore(json(activatedView(await backoffice.noelActivate(canonicalCode(code) as string, ipOf(request)))));
  } catch (e) {
    return cardFailure(e);
  }
}
