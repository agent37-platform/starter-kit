import { callBoard } from "@/lib/call-extras-server";
import { handleError, noStore } from "@/lib/http";
import { expertScope } from "../_call-scope";

type Ctx = { params: Promise<{ id: string; profile: string }> };

// `GET …/tableau?depuis=<ms>` — le tableau blanc que l'Expert tient pendant l'appel commencé à `depuis`, ou null.
export async function GET(request: Request, { params }: Ctx) {
  try {
    const { id, profile } = await params;
    const since = Number(new URL(request.url).searchParams.get("depuis"));
    if (!Number.isFinite(since) || since <= 0) return noStore({ board: null });
    return noStore({ board: await callBoard(await expertScope(id, profile), since) });
  } catch (e) {
    return handleError(e);
  }
}
