import { endTraining, expertScenarios, startTraining } from "@/lib/call-extras-server";
import { ApiError, handleError, noStore, readJson } from "@/lib/http";
import { parseChoice } from "@/lib/training";
import { expertScope } from "../_call-scope";

type Ctx = { params: Promise<{ id: string; profile: string }> };

// `GET …/entrainement` — les scénarios que l'Expert a préparés ; `PUT` — le client qu'il va jouer à l'appel qui suit ;
// `DELETE` — l'entraînement est fini.
export async function GET(_request: Request, { params }: Ctx) {
  try {
    const { id, profile } = await params;
    return noStore({ scenarios: await expertScenarios(await expertScope(id, profile)) });
  } catch (e) {
    return handleError(e);
  }
}

export async function PUT(request: Request, { params }: Ctx) {
  try {
    const { id, profile } = await params;
    const scenario = parseChoice(await readJson(request), Date.now());
    if (!scenario) throw new ApiError(400, "bad_request", "Donnez au moins un nom au client.");
    await startTraining(await expertScope(id, profile), scenario);
    return noStore({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}

export async function DELETE(_request: Request, { params }: Ctx) {
  try {
    const { id, profile } = await params;
    await endTraining(await expertScope(id, profile));
    return noStore({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
