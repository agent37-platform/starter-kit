import { requireBackofficeToken } from "@/lib/auth";
import { googlePage, isTransientFailure, titleFromGoogleHtml } from "@/lib/google-title";
import { handleError, json } from "@/lib/http";

// `GET /api/google-title?kind=slides&id=…` — the name of a Google Sheets, Docs or Slides an Expert linked
// (Leslie, 07/12): read from the page Google serves to anyone with the link. A private file gives null,
// and the card keeps the name the reply gave. Signed-in members only, so this is never an open relay.
export const dynamic = "force-dynamic";

const seen = new Map<string, { title: string | null; at: number }>();
const KEEP_MS = 60 * 60 * 1000;

export async function GET(request: Request) {
  try {
    await requireBackofficeToken("Les documents ne sont pas disponibles.");
    const q = new URL(request.url).searchParams;
    const page = googlePage(q.get("kind") ?? "", q.get("id") ?? "");
    if (!page) return json({ title: null }, 400);
    const had = seen.get(page);
    if (had && Date.now() - had.at < KEEP_MS) return withCache(json({ title: had.title }));
    let title: string | null = null;
    let status: number | null = null;
    try {
      const res = await fetch(page, { redirect: "manual", signal: AbortSignal.timeout(6000), headers: { "User-Agent": "Mozilla/5.0", "Accept-Language": "fr" } });
      status = res.status;
      if (res.ok) title = titleFromGoogleHtml((await res.text()).slice(0, 200_000));
    } catch {
      /* Google slow or unreachable: no answer this time */
    }
    // A failure is not an answer: never kept, so the next ask tries Google again.
    if (isTransientFailure(status)) return noStore(json({ title: null, failed: true }));
    if (seen.size > 2000) seen.clear();
    seen.set(page, { title, at: Date.now() });
    return withCache(json({ title }));
  } catch (e) {
    return handleError(e);
  }
}

function withCache<T extends Response>(res: T): T {
  res.headers.set("Cache-Control", "private, max-age=3600");
  return res;
}

function noStore<T extends Response>(res: T): T {
  res.headers.set("Cache-Control", "no-store");
  return res;
}
