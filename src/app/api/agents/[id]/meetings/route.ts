import { ApiError, handleError, json, noStore, readJson } from "@/lib/http";
import { isTimeZone } from "@/lib/meetings/minutes-parts";
import { readSendRule } from "@/lib/meetings/send-rule-store";
import { logFailure } from "@/lib/meetings/log";
import { meetings, parsePageRequest } from "@/lib/meetings/service";
import { deferAfterResponse, meetingRequester, meetingScope, sendPorts } from "./_scope";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const search = new URL(request.url).searchParams;
    const access = await meetingScope(id, search.get("profile"));
    const page = parsePageRequest(search);
    if (!page) throw new ApiError(400, "invalid_request", "Cette page de réunions n’existe pas.");
    const rule = await readSendRule(access.scope).catch((e) => {
      logFailure("send rule", e);
      return null;
    });
    const zone = request.headers.get("x-yelema-timezone")?.trim();
    // Sent in the name of whoever set the rule, never of whoever opened the list (Sélim, revue #233).
    const auto = rule?.auto ? { rule, ports: { ...sendPorts(access, request), me: rule.updatedBy ?? access.user.email }, timeZone: isTimeZone(zone) ? zone : "Africa/Abidjan" } : null;
    return noStore(await meetings.list(access.scope, deferAfterResponse, page, auto));
  } catch (e) {
    return handleError(e);
  }
}

export async function POST(request: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const body = await readJson<{ profile?: unknown; link?: unknown }>(request);
    const access = await meetingScope(id, body.profile);
    return json(await meetings.start(access.scope, body.link, await meetingRequester(access), deferAfterResponse), 201);
  } catch (e) {
    return handleError(e);
  }
}

export const maxDuration = 800;
