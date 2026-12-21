import { accordLabel, isAccordChoice } from "@/lib/accords";
import { readAccords, recordAccord } from "@/lib/accords-store";
import { requireAgentAccess, requireUser } from "@/lib/auth";
import { handleError, json, noStore, readJson } from "@/lib/http";
import type { MeetingScope } from "@/lib/meetings/drive";
import { resolveProfile } from "@/lib/profiles";

type Ctx = { params: Promise<{ id: string }> };

async function scopeOf(id: string, rawProfile: unknown = null) {
  const { row } = await requireAgentAccess(id);
  const { user } = await requireUser();
  const profile = await resolveProfile(row, rawProfile, "known");
  const scope: MeetingScope = { agentId: row.agent37_id, profile, userId: user.id, workspace: row.workspace_id };
  return { scope, user, profile };
}

// What the member answered to the experts of their instance, newest first (« Accords › Historique »).
export async function GET(_request: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const { scope } = await scopeOf(id);
    return noStore({ accords: await readAccords(scope) });
  } catch (e) {
    return handleError(e);
  }
}

// One answer kept: given on a card (once, always, deny) once the instance took it, or a « Toujours » taken back.
export async function POST(request: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const body = await readJson<{ profile?: unknown; label?: unknown; choice?: unknown }>(request);
    const label = accordLabel(body.label);
    if (!label || !isAccordChoice(body.choice)) return json({ error: { message: "Réponse invalide." } }, 400);
    const { scope, user, profile } = await scopeOf(id, body.profile);
    const by = user.name?.trim() || user.email || null;
    const accords = await recordAccord(scope, { at: new Date().toISOString(), profile, choice: body.choice, label, by });
    return noStore({ accords });
  } catch (e) {
    return handleError(e);
  }
}
