import { NextResponse } from "next/server";
import { backoffice, BackofficeError } from "@/lib/backoffice";
import { LINK_TOKEN, linkRefusal, NOEL_PATH, type LinkRefusal } from "@/lib/coffret";
import { openWithFirstName, signInWindow } from "@/lib/coffret-server";
import { ipOf } from "@/lib/guest-session";
import { authViaBackoffice, multiTenant, siteUrl } from "@/lib/runtime-config";
import { writeSession } from "@/lib/session";
import { requestSiteOrigin } from "@/lib/site-url";
import { hostOf } from "@/lib/tenant-resolver";

type Ctx = { params: Promise<{ token: string }> };

// `GET /noel/e/<jeton>` — le bouton de l'e-mail : ouvre la session de l'entreprise et mène aux Experts.
// Le jeton est porteur : jamais journalisé, jamais transmis en référent.
export async function GET(request: Request, { params }: Ctx) {
  if (!authViaBackoffice()) return new NextResponse(null, { status: 404 });
  const to = (path: string) => {
    const res = NextResponse.redirect(new URL(path, requestSiteOrigin(multiTenant(), siteUrl(), hostOf(request.headers), new URL(request.url).origin)), 303);
    res.headers.set("Cache-Control", "no-store");
    res.headers.set("Referrer-Policy", "no-referrer");
    return res;
  };
  const refuse = (why: LinkRefusal) => to(`${NOEL_PATH}?lien=${why}`);
  if (signInWindow(request)) return refuse("limited");
  const { token } = await params;
  if (!LINK_TOKEN.test(token)) return refuse("unknown");
  const opening = await openWithFirstName(() => backoffice.noelLink(token, ipOf(request)));
  if (opening.kind !== "session") return refuse(opening.kind === "refused" && opening.error instanceof BackofficeError ? linkRefusal(opening.error.status) : "unavailable");
  await writeSession(opening.session);
  return to("/");
}
