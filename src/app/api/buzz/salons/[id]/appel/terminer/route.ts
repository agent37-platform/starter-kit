import { handleError, noStore, readJson } from "@/lib/http";
import { endCall } from "@/lib/salon-calls/follow";

// `POST /api/buzz/salons/<id>/appel/terminer` `{ ticket }` — takes every Expert out of the meeting.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const body = await readJson<{ ticket?: unknown }>(request);
    return noStore(await endCall(id, body.ticket));
  } catch (e) {
    return handleError(e);
  }
}

export const maxDuration = 120;
