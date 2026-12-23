import { NextResponse, type NextRequest } from "next/server";
import { buildCsp, cspApplies, cspHeaderName, cspMode } from "@/lib/csp";
import { allowedOrigins, crossSiteWrite, csrfMode } from "@/lib/csrf";
import { COFFRET_SUBDOMAIN, coffretRedirect, isFormPath, isLandingPath } from "@/lib/coffret";
import { backofficeUrl, brandLogoUrl, multiTenant, siteUrl, supabaseUrl } from "@/lib/runtime-config";
import { LEGACY_SESSION_COOKIE, SESSION_COOKIE } from "@/lib/session";
import { requestSiteOrigin } from "@/lib/site-url";
import { updateSession } from "@/lib/supabase/middleware";
import { hostOf } from "@/lib/tenant-resolver";

export async function proxy(request: NextRequest) {
  const short = coffretShort(request);
  if (short) return short;
  const refused = refuseCrossSite(request);
  if (refused) return refused;
  return withCsp(request, await updateSession(request));
}

// The coffret's printed and mailed addresses (`/fatima`, `/c/<code>`, `/confirmer/<link>`) lead to its `/noel` pages.
function coffretShort(request: NextRequest): NextResponse | null {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const host = hostOf(request.headers);
  const signedIn = request.cookies.has(SESSION_COOKIE) || request.cookies.has(LEGACY_SESSION_COOKIE);
  const origin = requestSiteOrigin(multiTenant(), siteUrl(), host, request.nextUrl.origin);
  const page = isLandingPath(request.nextUrl.pathname) ? "index" : isFormPath(request.nextUrl.pathname) ? "inscription" : null;
  if (host?.startsWith(`${COFFRET_SUBDOMAIN}.`) && page) {
    // La page d'une carte et ses formulaires sont les fichiers statiques de la maquette ; une session ouverte va droit aux Experts.
    return signedIn ? NextResponse.redirect(new URL("/", origin), 307) : NextResponse.rewrite(new URL(`/noel/carte/${page}.html${request.nextUrl.search}`, request.url));
  }
  const to = coffretRedirect(host, request.nextUrl.pathname, signedIn);
  return to ? NextResponse.redirect(new URL(to + request.nextUrl.search, origin), 307) : null;
}

// Before anything else, and from headers alone: a write sent by another site's page goes no further.
function refuseCrossSite(request: NextRequest): NextResponse | null {
  const mode = csrfMode(process.env.CSRF_MODE);
  if (mode === "off" || !crossSiteWrite(request.method, request.headers, hostOf(request.headers), allowedOrigins(process.env.CSRF_ALLOWED_ORIGINS))) return null;
  console.warn(`[csrf] ${request.method} ${request.nextUrl.pathname} site=${request.headers.get("sec-fetch-site") ?? "-"} mode=${mode}`);
  return mode === "enforce" ? NextResponse.json({ error: { code: "cross_site", message: "Cette demande ne vient pas de l’application." } }, { status: 403 }) : null;
}

let csp: { key: string; value: string } | null = null;

function withCsp(request: NextRequest, response: NextResponse): NextResponse {
  const mode = cspMode(process.env.CSP_MODE);
  if (mode === "off" || !cspApplies(request.nextUrl.pathname)) return response;
  const env = process.env;
  const key = [backofficeUrl(), brandLogoUrl(), supabaseUrl(), env.CSP_IMG_SRC, env.CSP_CONNECT_SRC, env.CSP_FRAME_SRC].join("\n");
  if (csp?.key !== key) {
    csp = { key, value: buildCsp({ dev: env.NODE_ENV !== "production", own: [backofficeUrl(), brandLogoUrl(), supabaseUrl()], img: env.CSP_IMG_SRC, connect: env.CSP_CONNECT_SRC, frame: env.CSP_FRAME_SRC }) };
  }
  response.headers.set(cspHeaderName(mode), csp.value);
  return response;
}

export const config = {
  // Kept equal to PROXY_MATCHER (lib/proxy-matcher.ts, tested): Next reads this value from the source, it cannot be imported.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|api/composio-mcp|api/firecrawl/|v1/scrape|v1/search|v1/map|v2/scrape|v2/search|v2/map|api/memory-mcp|api/yele-mcp|api/stt|api/webhooks/meetstream|api/webhooks/recall|api/meetings/icons/|api/meetings/photo/|api/salon-voice|(?!api/).*\\.(?:svg|png|jpg|jpeg|gif|webp|mp4)$).*)",
  ],
};
