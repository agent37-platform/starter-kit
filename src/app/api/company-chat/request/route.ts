import { requireUser } from "@/lib/auth";
import { backoffice, type CompanyChatRequest } from "@/lib/backoffice";
import { ApiError, handleError, json, readJson } from "@/lib/http";
import { authViaBackoffice } from "@/lib/runtime-config";
import { readSession } from "@/lib/session";
import { parseCompanyChatRequest } from "@/lib/company-chat-request";

// `POST /api/company-chat/request` — an admin asks Yelema to open the company chat. Passed on to the back office,
// which checks the role again and tells Yelema's team; the app opens nothing.
export async function POST(request: Request) {
  try {
    await requireUser();
    if (!authViaBackoffice()) throw new ApiError(404, "not_found", "Cette demande n’est pas disponible.");
    const session = await readSession();
    if (!session) throw new ApiError(401, "unauthorized", "Connectez-vous pour continuer.");
    const body: CompanyChatRequest | null = parseCompanyChatRequest(await readJson(request));
    if (!body) throw new ApiError(400, "invalid", "Choisissez au moins le nombre de collègues.");
    return json(await backoffice.requestCompanyChat(session.accessToken, body));
  } catch (e) {
    return handleError(e);
  }
}
