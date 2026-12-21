import { requireBackofficeToken } from "@/lib/auth";
import { backoffice } from "@/lib/backoffice";
import { SECURITY_PAGE } from "@/lib/features";
import { ApiError, handleError, json, readJson } from "@/lib/http";
import { isSecurityBody, parseSecurity } from "@/lib/security";

const token = () => {
  if (!SECURITY_PAGE) throw new ApiError(404, "not_found", "Cette page n’est pas disponible.");
  return requireBackofficeToken("Cette page n’est pas disponible.", { admin: "Cette page est réservée aux administrateurs." });
};

// `GET|PUT /api/security` — Paramètres › Sécurité, for admins: read and saved at the back office, checked both ways.
export async function GET() {
  try {
    const res = json(parseSecurity(await backoffice.security(await token())));
    res.headers.set("Cache-Control", "no-store");
    return res;
  } catch (e) {
    return handleError(e);
  }
}

export async function PUT(request: Request) {
  try {
    const t = await token();
    const body = await readJson(request);
    if (!isSecurityBody(body)) throw new ApiError(400, "invalid_request", "Ces réglages sont incomplets. Rechargez la page.");
    return json(parseSecurity(await backoffice.saveSecurity(t, parseSecurity(body))));
  } catch (e) {
    return handleError(e);
  }
}
