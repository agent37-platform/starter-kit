import "server-only";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { BackofficeError, type BoNoelOpened, type BoSession } from "@/lib/backoffice";
import { canonicalCode, encodeFirstName, FIRST_NAME_COOKIE, FIRST_NAME_MAX_AGE_S } from "@/lib/coffret";
import { rateWindow, sameOriginPost } from "@/lib/guest-access";
import { ipOf, noStore } from "@/lib/guest-session";
import { apiError, handleError } from "@/lib/http";
import { openingStep, type Opening } from "@/lib/signin-steps";

// Les routes d'un code (`src/app/noel/c/[code]/*`) : appelées par la page, jamais par un autre site, bornées par
// adresse (large : plusieurs personnes derrière un même NAT) et par code. Le code ne sert de clé qu'en mémoire.

const limit = (perIp: number, perCard: number, ms: number) => ({ ip: rateWindow(perIp, ms), card: rateWindow(perCard, ms) });
const LIMITS = { read: limit(300, 40, 60_000), activate: limit(30, 5, 10 * 60_000), session: limit(120, 60, 10 * 60_000) };
const SIGNIN = rateWindow(30, 10 * 60_000);
const INVALID = "Ce code n’est pas valable : vérifie-le dans ton e-mail de bienvenue.";

/** null pour continuer ; sinon le refus (code mal formé, autre site, trop d'essais). */
export function guardCard(request: Request, raw: string, kind: keyof typeof LIMITS): NextResponse | null {
  const token = canonicalCode(raw);
  if (!token) return noStore(apiError(INVALID, 404, "not_found"));
  if (kind !== "read" && !sameOriginPost(request.headers)) return apiError("Requête refusée.", 403, "forbidden");
  const now = Date.now();
  const ip = ipOf(request);
  const hit = [ip ? LIMITS[kind].ip(ip, now) : null, LIMITS[kind].card(token, now)].find((h) => h && !h.ok);
  if (!hit || hit.ok) return null;
  const res = apiError("Trop d’essais. Réessaie dans quelques minutes.", 429, "rate_limited");
  res.headers.set("Retry-After", String(hit.retryAfter));
  return res;
}

/** Un refus du back-office pour la carte : sa phrase et son code (la page en dépend), sinon une panne. */
export function cardFailure(e: unknown): NextResponse {
  if (e instanceof BackofficeError && e.status < 500 && e.status !== 401) {
    return noStore(apiError(e.status === 404 ? INVALID : e.message, e.status, e.code));
  }
  if (e instanceof BackofficeError) return noStore(apiError(e.status === 503 && e.message ? e.message : "Le service est momentanément indisponible. Réessaie dans un instant.", e.status === 401 ? 503 : e.status, e.code));
  return noStore(handleError(e));
}

const UNKNOWN_COMPANY = "Entreprise inconnue : vérifie le nom, ou écris à l’équipe Yelema.";
const SENT = "Ton lien d’accès vient de partir par e-mail.";

/** Un refus du back-office pour le nom d'entreprise tapé : même message pour tout nom inconnu. */
export function companyFailure(e: unknown): NextResponse {
  if (e instanceof BackofficeError && e.status === 404) return noStore(apiError(UNKNOWN_COMPANY, 404, "not_found"));
  return cardFailure(e);
}

/** L'inscription refusée : son champ fautif ; pas encore ouvert, en pose ou fini, l'inscription et l'e-mail ont eu lieu. */
export function joinFailure(e: unknown): NextResponse {
  if (!(e instanceof BackofficeError)) return cardFailure(e);
  if (e.status === 404) return noStore(apiError("Entreprise non reconnue : contacte l’équipe Yelema.", 404, "not_found"));
  if (e.status === 422) return noStore(NextResponse.json({ error: { code: e.code, field: typeof e.details.field === "string" ? e.details.field.slice(0, 40) : undefined, message: e.message } }, { status: 422 }));
  if (e.status === 425 || e.status === 409 || e.status === 410) return noStore(apiError(`${e.message} ${SENT}`.trim(), e.status, e.code));
  return cardFailure(e);
}

/** L'ouverture d'une session du coffret ; le prénom rendu est gardé pour l'accueil (effacé s'il manque). */
export async function openWithFirstName(open: () => Promise<BoNoelOpened>): Promise<Opening<BoSession>> {
  let firstName: unknown = null;
  const opening = await openingStep(async () => {
    const r = await open();
    firstName = r.firstName;
    return r;
  });
  if (opening.kind !== "session") return opening;
  const jar = await cookies();
  const value = encodeFirstName(firstName);
  if (value) jar.set(FIRST_NAME_COOKIE, value, { httpOnly: false, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: FIRST_NAME_MAX_AGE_S });
  else jar.delete(FIRST_NAME_COOKIE);
  return opening;
}

/** Les routes sans code (connexion, inscription, confirmation, entrée par le nom) : même origine, bornées par adresse. */
export function guardSignIn(request: Request): NextResponse | null {
  if (!sameOriginPost(request.headers)) return apiError("Requête refusée.", 403, "forbidden");
  return signInWindow(request);
}

/** Le lien de l'e-mail (GET) : borné par adresse comme les autres entrées. */
export function signInWindow(request: Request): NextResponse | null {
  const ip = ipOf(request);
  const hit = ip ? SIGNIN(ip, Date.now()) : null;
  if (!hit || hit.ok) return null;
  const res = apiError("Trop d’essais. Réessaie dans quelques minutes.", 429, "rate_limited");
  res.headers.set("Retry-After", String(hit.retryAfter));
  return res;
}

/** Un petit corps JSON lu sans lever : un objet, sinon `{}`. */
export function jsonObject(raw: string | null): Record<string, unknown> {
  try {
    const v: unknown = JSON.parse(raw ?? "");
    return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
