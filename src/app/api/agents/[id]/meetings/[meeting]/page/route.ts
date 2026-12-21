import { handleError } from "@/lib/http";
import { MINUTES_PAGE_CSP, meetings } from "@/lib/meetings/service";
import { meetingScope } from "../../_scope";

type Ctx = { params: Promise<{ id: string; meeting: string }> };

// `GET /api/agents/{id}/meetings/{meeting}/page?profile=` — the minutes read in the app, for the member only.
export async function GET(request: Request, { params }: Ctx) {
  try {
    const { id, meeting } = await params;
    const { scope } = await meetingScope(id, new URL(request.url).searchParams.get("profile"));
    return new Response(await meetings.page(scope, meeting), {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "private, no-store",
        "Content-Security-Policy": MINUTES_PAGE_CSP,
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
      },
    });
  } catch (e) {
    return handleError(e);
  }
}
