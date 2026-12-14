import { handleError, noStore, readJson } from "@/lib/http";
import { callView } from "@/lib/salon-calls/follow";

// `POST /api/buzz/salons/<id>/appel/etat` `{ ticket }` — where the call's Experts stand. POST: the ticket stays out of URLs and logs.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const body = await readJson<{ ticket?: unknown }>(request);
    return noStore(await callView(id, body.ticket));
  } catch (e) {
    return handleError(e);
  }
}

export const maxDuration = 60;
