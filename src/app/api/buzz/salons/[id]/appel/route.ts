import { ApiError, handleError, json, noStore, readJson } from "@/lib/http";
import { parseSalonKeys } from "@/lib/salon-calls/experts";
import { callSetup, launchCall } from "@/lib/salon-calls/launch";
import { callMeetingSource } from "@/lib/salon-calls/meeting";
import { multiTenant, siteUrl } from "@/lib/runtime-config";
import { requestSiteOrigin } from "@/lib/site-url";
import { hostOf } from "@/lib/tenant-resolver";

type Ctx = { params: Promise<{ id: string }> };

// `GET /api/buzz/salons/<id>/appel` — the calendars the member may create the call's meeting with, and their notetaker.
export async function GET(_request: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    return noStore(await callSetup(id));
  } catch (e) {
    return handleError(e);
  }
}

// `POST /api/buzz/salons/<id>/appel` `{ cles, account? } | { cles, lien }` — launches the call: the meeting (created on
// the calendar `account`, or the existing meeting `lien`), one bot per Expert of the salon, the launcher's notetaker.
export async function POST(request: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const body = await readJson<{ cles?: unknown; account?: unknown; lien?: unknown }>(request);
    const keys = parseSalonKeys(body.cles);
    if (!keys) throw new ApiError(400, "invalid_request", "Les participants du salon n’ont pas pu être lus.");
    const source = callMeetingSource({ account: body.account, link: body.lien });
    if (!source) throw new ApiError(400, "invalid_link", "Collez le lien d’une réunion Google Meet ou Microsoft Teams.");
    const origin = requestSiteOrigin(multiTenant(), siteUrl(), hostOf(request.headers), new URL(request.url).origin);
    const { ticket, view } = await launchCall(id, { keys, source, origin });
    const res = json({ ticket, ...view }, 201);
    res.headers.set("Cache-Control", "no-store");
    return res;
  } catch (e) {
    return handleError(e);
  }
}

export const maxDuration = 300;
