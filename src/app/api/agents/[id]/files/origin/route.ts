import { agent37 } from "@/lib/agent37";
import { requireAgentAccess } from "@/lib/auth";
import { candidateSessions, isRoutineSession, wroteFile } from "@/lib/file-origin";
import { ApiError, handleError, json } from "@/lib/http";
import type { ChatHistoryMessage } from "@/lib/types";
import { profileQuery, resolveProfile } from "@/lib/profiles";

type Ctx = { params: Promise<{ id: string }> };

const PARALLEL = 4;

// The conversation of this Expert (?profile=) that wrote the file (?path=, ?modified= in ms), or null.
export async function GET(request: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const { row } = await requireAgentAccess(id);
    const url = new URL(request.url);
    const path = url.searchParams.get("path") ?? "";
    if (!path.includes("Livrables/")) throw new ApiError(400, "invalid_request", "Fichier inconnu.");
    const query = profileQuery(await resolveProfile(row, url.searchParams.get("profile")));
    const modified = Number(url.searchParams.get("modified")) || null;

    const { data } = await agent37.listSessions(id, query);
    const ids = candidateSessions(data, modified);
    const histories: { id: string; history: ChatHistoryMessage[] }[] = [];
    for (let i = 0; i < ids.length; i += PARALLEL) {
      const read = await Promise.all(
        ids.slice(i, i + PARALLEL).map(async (s) => ({ id: s, history: (await agent37.getSession(id, s, query).catch(() => null))?.history ?? [] }))
      );
      histories.push(...read);
      // The path itself is a sure sign: no need to read further.
      const hit = read.find((r) => wroteFile(r.history, path));
      if (hit) return json({ session_id: hit.id });
    }
    const byName = histories.find((r) => wroteFile(r.history, path, true));
    if (byName) return json({ session_id: byName.id });
    // None names it: the one conversation of the member active when it was written, never a routine's run, and
    // only when there is no doubt; else a new conversation (Leslie, 13/12).
    const chats = ids.filter((s) => !isRoutineSession(s));
    return json({ session_id: modified && chats.length === 1 ? chats[0] : null });
  } catch (e) {
    return handleError(e);
  }
}
