import { backoffice } from "@/lib/backoffice";
import { apiError, handleError, json, readJson } from "@/lib/http";
import { parseMailIndexBody } from "@/lib/mail-index";
import { noStore } from "../../mail/_session";
import { token } from "../_shared";

// `GET|PUT /api/account/mail-index` — « Mes e-mails indexés sur mon espace » : the member's choice, kept by the back office.
export async function GET() {
  try {
    return noStore(json(await backoffice.mailIndex(await token())));
  } catch (e) {
    return handleError(e);
  }
}

export async function PUT(request: Request) {
  try {
    const t = await token();
    const body = parseMailIndexBody(await readJson(request));
    if (!body) return apiError("enabled attend true ou false.", 400, "invalid_request");
    return noStore(json(await backoffice.setMailIndex(t, body.enabled)));
  } catch (e) {
    return handleError(e);
  }
}
