import { requireAgentAccess } from "@/lib/auth";
import { hermesCron } from "@/lib/hermes-cron";
import { handleError, json } from "@/lib/http";
import { routineExpert } from "../routines/_body";

export const maxDuration = 60;

type Ctx = { params: Promise<{ id: string }> };

const MAX_IDS = 30;
const TASK_ID = /^t_[0-9a-z]+$/;
// The board keeps a task's state as long as it was touched in the last 14 days (the engine's ceiling, I79).
const HOURS = 336;

// `GET /api/agents/[id]/taches?profile=<expert>&ids=t_a,t_b` : where the tasks a conversation shows stand now, read
// on the expert's board (image I79, `/p/<expert>/api/taches`). A task card in the chat was a copy of the task's state
// when it was handed over (« En cours » forever, Leslie 20/12): the card asks here instead. `taches: null` when the
// image cannot list tasks yet; a task no longer on the board is left out.
export async function GET(request: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const { row } = await requireAgentAccess(id);
    const url = new URL(request.url);
    const ids = new Set((url.searchParams.get("ids") ?? "").split(",").map((x) => x.trim()).filter((x) => TASK_ID.test(x)).slice(0, MAX_IDS));
    const expert = await routineExpert(row, url.searchParams.get("profile"), { skills: false });
    if (ids.size === 0) return json({ taches: [] });
    const all = await hermesCron.taches(id, expert.profile, HOURS);
    if (all === null) return json({ taches: null });
    const taches = all
      .filter((t) => ids.has(t.id))
      .map((t) => ({ id: t.id, statut: t.statut, resume: t.resume, blocage: t.blocage, conversation: t.conversation, creee: t.creee, debut: t.debut, fin: t.fin }));
    return json({ taches });
  } catch (e) {
    return handleError(e);
  }
}
