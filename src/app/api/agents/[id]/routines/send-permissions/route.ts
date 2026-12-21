import { agent37 } from "@/lib/agent37";
import { requireAgentAccess } from "@/lib/auth";
import { hermesCron } from "@/lib/hermes-cron";
import { handleError, noStore } from "@/lib/http";
import { profileQuery } from "@/lib/profiles";
import { routinesOf } from "@/lib/routine-store";
import { grantViews, parseGrants } from "@/lib/routine-sends";
import { routineExpert } from "../_body";

type Ctx = { params: Promise<{ id: string }> };

// The agreements to send one expert's routines hold.
// `grants: null`: nothing to show (Claude Code, or an instance or gateway without the route).
export async function GET(request: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const { row } = await requireAgentAccess(id);
    const [{ profile }, store] = await Promise.all([routineExpert(row, new URL(request.url).searchParams.get("expert"), { skills: false }), routinesOf(id)]);
    if (store !== hermesCron) return noStore({ grants: null });

    const upstream = await agent37.routineSends(id, profileQuery(profile));
    const read = parseGrants(upstream.status, upstream.ok ? await upstream.json().catch(() => null) : null);
    if (!upstream.ok) await upstream.body?.cancel().catch(() => undefined);
    // Unreadable: the routines still show, without their mark.
    if (read === "error" || read.grants === null) {
      if (read === "error") console.error(`[routines/send-permissions] instance ${upstream.status}`);
      return noStore({ grants: null });
    }
    return noStore({ grants: grantViews(read.grants) });
  } catch (e) {
    return handleError(e);
  }
}
