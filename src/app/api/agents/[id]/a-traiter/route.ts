import { agent37 } from "@/lib/agent37";
import { inboxReply, type InboxItem } from "@/lib/a-traiter";
import { requireAgentAccess } from "@/lib/auth";
import { handleError, noStore } from "@/lib/http";
import { profileQuery, resolveProfile } from "@/lib/profiles";

type Ctx = { params: Promise<{ id: string }> };

const MAX_PROFILES = 20;

// « À traiter » (?profiles=a,b): what each expert of the caller's instance needs from them, read on the instance and
// kept nowhere else. `supported: false`: no expert's image has the route. `partial`: an expert could not be read.
export async function GET(request: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const { row } = await requireAgentAccess(id);
    const asked = [...new Set((new URL(request.url).searchParams.get("profiles") ?? "").split(",").map((p) => p.trim()).filter(Boolean))].slice(0, MAX_PROFILES);
    const items: InboxItem[] = [];
    let supported = false;
    let partial = false;
    await Promise.all(
      asked.map(async (raw) => {
        try {
          const profile = await resolveProfile(row, raw, "known");
          const upstream = await agent37.inbox(id, profileQuery(profile));
          const reply = inboxReply(upstream.status, await upstream.json().catch(() => null), id, profile);
          if (reply === "error") {
            console.error(`[a-traiter] instance ${upstream.status}`);
            partial = true;
          } else if (reply.items) {
            supported = true;
            items.push(...reply.items);
          }
        } catch (e) {
          console.error("[a-traiter] read", e instanceof Error ? e.message : e);
          partial = true;
        }
      })
    );
    return noStore({ items, supported, partial });
  } catch (e) {
    return handleError(e);
  }
}
