import { agent37, Agent37Error } from "@/lib/agent37";
import { closeReply, isDecision, isEtat, isItemId, MAX_NOTE } from "@/lib/a-traiter";
import { requireAgentAccess } from "@/lib/auth";
import { handleError, json, readJson } from "@/lib/http";
import { DEFAULT_PROFILE, resolveProfile } from "@/lib/profiles";

type Ctx = { params: Promise<{ id: string; itemId: string }> };

// The member marks an item handled or ignored: one line appended on the instance. A parked send is answered on its card.
export async function POST(request: Request, { params }: Ctx) {
  try {
    const { id, itemId } = await params;
    const { row } = await requireAgentAccess(id);
    const body = await readJson<{ profile?: unknown; etat?: unknown; decision?: unknown; note?: unknown }>(request);
    const profile = await resolveProfile(row, body.profile, "known");
    const note = typeof body.note === "string" ? body.note.trim() : "";
    if (!isItemId(itemId) || !isEtat(body.etat) || (body.decision !== undefined && !isDecision(body.decision)) || note.length > MAX_NOTE) {
      return json({ status: "error" }, 400);
    }
    const upstream = await agent37
      .closeInboxItem(id, itemId, { etat: body.etat, ...(isDecision(body.decision) ? { decision: body.decision } : {}), ...(note ? { note } : {}), ...(profile !== DEFAULT_PROFILE ? { profile } : {}) })
      .catch((e: unknown) => {
        if (e instanceof Agent37Error) throw e;
        console.error("[a-traiter] close", e instanceof Error ? e.message : e);
        return null;
      });
    if (!upstream) return json({ status: "error" }, 502);
    await upstream.body?.cancel().catch(() => undefined);
    const reply = closeReply(upstream.status);
    if (reply.status === "error") console.error(`[a-traiter] close upstream ${upstream.status}`);
    return json({ status: reply.status }, reply.http);
  } catch (e) {
    return handleError(e);
  }
}
