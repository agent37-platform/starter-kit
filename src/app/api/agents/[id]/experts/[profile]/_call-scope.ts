import "server-only";
import { requireAgentAccess, requireUser } from "@/lib/auth";
import { ApiError } from "@/lib/http";
import type { MeetingScope } from "@/lib/meetings/drive";
import { DEFAULT_PROFILE, resolveProfile } from "@/lib/profiles";

/** Le dossier d'un Expert du membre, pour ce que l'appel y lit et y écrit. */
export async function expertScope(id: string, raw: string): Promise<MeetingScope> {
  const { row } = await requireAgentAccess(id);
  const profile = await resolveProfile(row, raw);
  if (profile === DEFAULT_PROFILE) throw new ApiError(400, "invalid_request", "Expert inconnu");
  const { user } = await requireUser();
  return { agentId: row.agent37_id, profile, userId: user.id, workspace: row.workspace_id };
}
