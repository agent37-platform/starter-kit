import { requireBackofficeToken } from "@/lib/auth";
import { backoffice, BackofficeError } from "@/lib/backoffice";
import { ApiError, handleError, json, readJson } from "@/lib/http";
import { companyInboxRefusal, parseCompanyInboxInput } from "@/lib/mail";
import { noStore } from "../../_session";

const UNAVAILABLE = "Les e-mails des experts ne sont pas disponibles.";
const ADMINS_ONLY = "Seul un administrateur attribue ou retire l’adresse e-mail d’un expert.";

// `POST /api/mail/inboxes/company` — an admin has an expert use a Gmail or Outlook box the company already
// connected (Connecteurs), in place of a Yelema address. The back office checks the account, keeps the link
// and answers the inbox (`kind: "company"`). Until it gives this, its 404 or 501 reads « Pas encore disponible ».
// Contract: docs/plans/boite-entreprise-expert.md.
export async function POST(request: Request) {
  try {
    const token = await requireBackofficeToken(UNAVAILABLE, { admin: ADMINS_ONLY });
    const input = parseCompanyInboxInput(await readJson<unknown>(request));
    if (!input) throw new ApiError(400, "invalid_request", "Choisissez une boîte de l’entreprise.");
    try {
      return noStore(json({ inbox: await backoffice.assignCompanyInbox(token, input) }));
    } catch (e) {
      if (e instanceof BackofficeError) {
        const r = companyInboxRefusal(e.status, e.code, e.message);
        throw new ApiError(r.status, r.code, r.message);
      }
      throw e;
    }
  } catch (e) {
    return handleError(e);
  }
}
