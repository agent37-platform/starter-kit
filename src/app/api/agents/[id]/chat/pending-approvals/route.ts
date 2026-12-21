import { agent37 } from "@/lib/agent37";
import { requireAgentAccess } from "@/lib/auth";
import { ApiError, handleError, noStore } from "@/lib/http";
import { listReply } from "@/lib/pending-sends";
import { profileQuery, resolveProfile } from "@/lib/profiles";
import { upstreamErrorMessage } from "../../_helpers";

type Ctx = { params: Promise<{ id: string }> };

// The sends one expert of the caller's instance parked until the member answers, every conversation of that
// expert. `sends: null`: the instance (or the gateway before it) does not have the route — nothing to show.
export async function GET(request: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const { row } = await requireAgentAccess(id);
    const query = profileQuery(await resolveProfile(row, new URL(request.url).searchParams.get("profile"), "known"));

    const upstream = await agent37.pendingSends(id, query);
    const reply = listReply(upstream.status, upstream.ok ? await upstream.json().catch(() => null) : null);
    if (reply === "error") throw new ApiError(502, "upstream_error", await upstreamErrorMessage(upstream, "chat/pending-approvals", "Les envois en attente n’ont pas pu être lus."));
    if (!upstream.ok) await upstream.body?.cancel().catch(() => undefined);
    return noStore(reply);
  } catch (e) {
    return handleError(e);
  }
}
