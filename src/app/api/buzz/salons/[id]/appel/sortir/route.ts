import { handleError, noStore, readJson } from "@/lib/http";
import { removeCallExpert } from "@/lib/salon-calls/follow";

// `POST /api/buzz/salons/<id>/appel/sortir` `{ ticket, bot }` — takes one Expert out of the meeting.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const body = await readJson<{ ticket?: unknown; bot?: unknown }>(request);
    return noStore(await removeCallExpert(id, body.ticket, body.bot));
  } catch (e) {
    return handleError(e);
  }
}

export const maxDuration = 60;
