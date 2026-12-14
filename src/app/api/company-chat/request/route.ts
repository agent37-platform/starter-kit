import { requireBackofficeToken } from "@/lib/auth";
import { backoffice } from "@/lib/backoffice";
import { ApiError, handleError, json, readJson } from "@/lib/http";
import { parseCompanyChatRequest } from "@/lib/company-chat-request";

// `POST /api/company-chat/request` — an admin asks Yelema to open the company chat. Passed on to the back office,
// which checks the role again and tells Yelema's team; the app opens nothing.
export async function POST(request: Request) {
  try {
    const token = await requireBackofficeToken("Cette demande n’est pas disponible.", { admin: "Seul un administrateur peut demander l’ouverture." });
    const body = parseCompanyChatRequest(await readJson(request));
    if (!body) throw new ApiError(400, "invalid", "Choisissez au moins le nombre de collègues.");
    return json(await backoffice.requestCompanyChat(token, body));
  } catch (e) {
    return handleError(e);
  }
}
