import { requireAgentAccess } from "@/lib/auth";
import { hermesCron } from "@/lib/hermes-cron";
import { apiError, handleError, json, readJson } from "@/lib/http";
import { routinesOf } from "@/lib/routine-store";
import { deliveryChoices } from "@/lib/routines";
import { routineExpert } from "../../_body";

export const maxDuration = 60;

type Ctx = { params: Promise<{ id: string; routineId: string }> };
const UNSUPPORTED = "Le choix des canaux d’une routine arrive avec la prochaine mise à jour de cet Expert.";

// The channels a routine delivers to (Leslie, 13/12: « cochés par défaut, décochables par routine »): GET lists the
// Expert's channels with the routine's choice, PUT { expert, targets } keeps the ticked ones. The app always.
export async function GET(request: Request, { params }: Ctx) {
  try {
    const { id, routineId } = await params;
    const { row } = await requireAgentAccess(id);
    const [expert, store] = await Promise.all([routineExpert(row, new URL(request.url).searchParams.get("expert"), { skills: false }), routinesOf(id)]);
    if (store !== hermesCron) return apiError(UNSUPPORTED, 409, "unsupported");
    const [available, routines] = await Promise.all([hermesCron.deliveryTargets(id, expert.profile), hermesCron.list(id, expert.profile, expert.name)]);
    const routine = routines.find((r) => r.id === routineId);
    if (!routine) return apiError("Cette routine n’existe plus.", 404, "not_found");
    return json({ choices: deliveryChoices(routine.deliver, available) });
  } catch (e) {
    return handleError(e);
  }
}

export async function PUT(request: Request, { params }: Ctx) {
  try {
    const { id, routineId } = await params;
    const { row } = await requireAgentAccess(id);
    const body = await readJson<{ expert?: unknown; targets?: unknown }>(request);
    const targets = Array.isArray(body.targets) ? body.targets.filter((t): t is string => typeof t === "string" && t.length <= 200).slice(0, 20) : null;
    if (!targets) return apiError("Choisissez les canaux.", 400, "invalid");
    const [expert, store] = await Promise.all([routineExpert(row, body.expert, { skills: false }), routinesOf(id)]);
    if (store !== hermesCron) return apiError(UNSUPPORTED, 409, "unsupported");
    const routine = await hermesCron.setDelivery(id, expert.profile, expert.name, routineId, targets);
    return json({ routine });
  } catch (e) {
    return handleError(e);
  }
}
