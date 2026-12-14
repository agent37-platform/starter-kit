import { agent37 } from "@/lib/agent37";
import { requireAgentAccess } from "@/lib/auth";
import { ApiError, handleError, json, readJson } from "@/lib/http";
import { profileQuery } from "@/lib/profiles";
import { revokedAgreement, signedAgreement } from "@/lib/routine-permission";
import { checkChoice, CONSIGNE_CHANGED, grantReply, isJobId, isSha256, type GrantView } from "@/lib/routine-sends";
import { routineExpert } from "../../_body";

type Ctx = { params: Promise<{ id: string; routineId: string }> };

// The member lets one routine send on its own: the back office signs the choice and the hash of the prompt the
// window showed, the instance (through the gateway) checks both and keeps it. Asked once; a cut answers 502.
export async function POST(request: Request, { params }: Ctx) {
  try {
    const { id, routineId } = await params;
    const { row } = await requireAgentAccess(id);
    const body = await readJson<{ expert?: unknown; consigneSha256?: unknown }>(request);
    if (!isJobId(routineId)) throw new ApiError(404, "not_found", "Cette routine n’existe plus.");
    const choice = checkChoice(body);
    if ("error" in choice) throw new ApiError(400, "invalid_request", choice.error);
    if (!isSha256(body.consigneSha256)) throw new ApiError(409, "consigne_changed", CONSIGNE_CHANGED);
    const { profile } = await routineExpert(row, body.expert, { skills: false });

    const envelope = await signedAgreement({ agentId: id, profile, job: routineId, choice, source: "app", consigneSha256: body.consigneSha256 });
    const upstream = await agent37.setRoutineSend(id, routineId, envelope, profile);
    const reply = grantReply(upstream.status, await upstream.json().catch(() => null));
    if (reply.http !== 200) {
      console.error(`[routines/send-permission] instance ${upstream.status} (${reply.code})`);
      throw new ApiError(reply.http, reply.code, reply.message);
    }
    const grant: GrantView = { job: routineId, ...choice, ancien: false };
    return json({ grant });
  } catch (e) {
    return handleError(e);
  }
}

// Withdraws the agreement: noted by the back office first (never renewed), then dropped on the instance. The
// routine asks again for anything it would send outside the member's company.
export async function DELETE(request: Request, { params }: Ctx) {
  try {
    const { id, routineId } = await params;
    const { row } = await requireAgentAccess(id);
    if (!isJobId(routineId)) throw new ApiError(404, "not_found", "Cette routine n’existe plus.");
    const { profile } = await routineExpert(row, new URL(request.url).searchParams.get("expert"), { skills: false });

    const envelope = await revokedAgreement({ profile, job: routineId });
    const upstream = await agent37.dropRoutineSend(id, routineId, profileQuery(profile), envelope);
    // Nothing held for this routine is what was asked.
    const reply = upstream.status === 404 ? { http: 200, code: "ok", message: "" } : grantReply(upstream.status, await upstream.json().catch(() => null));
    await upstream.body?.cancel().catch(() => undefined);
    if (reply.http !== 200) throw new ApiError(reply.http, reply.code, reply.message);
    return json({ job: routineId, withdrawn: true });
  } catch (e) {
    return handleError(e);
  }
}
