import { requireBackofficeToken } from "@/lib/auth";
import { backoffice } from "@/lib/backoffice";
import { OPENING_PREFIX } from "@/lib/coffret";
import { ApiError, handleError, noStore, readJson } from "@/lib/http";

const PROFILE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;

// `POST /api/noel/opening` — le message qui fait écrire l'Expert en premier, rendu une seule fois par carte.
export async function POST(request: Request) {
  try {
    const token = await requireBackofficeToken("Le coffret n’est pas disponible ici.");
    const { profile } = await readJson<{ profile?: unknown }>(request);
    if (typeof profile !== "string" || !PROFILE.test(profile)) throw new ApiError(400, "invalid_request", "Expert inconnu.");
    const { input } = await backoffice.noelOpening(token, profile);
    // Seul un message d'ouverture part sans clic : rien d'autre ne passe par ici.
    return noStore({ input: typeof input === "string" && input.startsWith(OPENING_PREFIX) && input.length <= 8_000 ? input : null });
  } catch (e) {
    return handleError(e);
  }
}
