// The mobile app reads its instance here with the back office's access token in `Authorization: Bearer`,
// no cookie. Only these routes, and only without a session cookie; the token is checked against the
// project's keys first, then goes down the cookie's own path (same access checks). Pure, so it is tested.
// Contract: docs/plans/mobile-par-la-passerelle.md.
import type { VerifiedClaims } from "./jwt.ts";
import type { FileEntry } from "./types.ts";

const AGENT = "^\\/api\\/agents\\/[A-Za-z0-9_-]{1,64}\\/";
const ID = "[A-Za-z0-9_.:-]{1,128}";
const READ = new RegExp(`${AGENT}(deliverables|files\\/tree|files\\/content|files\\/thumb|events|chat\\/sessions|chat\\/sessions\\/${ID}|chat\\/by-profile|chat\\/responses\\/${ID}\\/stream|experts\\/${ID}\\/(jour-zero|tableau))$`);
// An Expert's day-zero file: the phone shows « Bien démarrer » at Djénéba and a « 1 » on an Expert still to install,
// as the web does (Leslie, 23/11).
// The board an Expert draws during a call (`tableau`): the phone shows it live too (Leslie, 15/12).
// The phone's chat: the same conversations as the web, written the same way (a turn, stopping it, an approval), and
// the ticket of a turn opened on the runtime gateway itself (`chat/open`).
const WRITE = new RegExp(`${AGENT}chat\\/(files|open|responses|responses\\/${ID}\\/(cancel|approval|steer))$`);
// The phone's salons (Buzz): the overview (relay address, directory, salons), admitting the phone's own key, opening a
// salon, and the notice that the member wrote. The messages themselves go phone ⇄ relay, signed by the phone's key.
const BUZZ_READ = /^\/api\/buzz$/;
const BUZZ_WRITE = /^\/api\/buzz\/(devices|salons|sent)$/;
// A file over 4 MB from the phone, in parts (lib/upload-parts.ts): started, each part, then where it goes.
const UPLOAD_WRITE = new RegExp(`^\\/api\\/uploads(\\/${ID}\\/(parts\\/\\d{1,2}|complete))?$`);

// Renaming or deleting a conversation from the phone, as the web's « … » menu does. Only one session, never the list.
const SESSION_EDIT = new RegExp(`${AGENT}chat\\/sessions\\/${ID}$`);
// The sends an Expert parked because nobody answered its card in time: the phone reads them and answers one, as the
// web's « Envoi en attente de votre accord » card.
const PENDING_SENDS = new RegExp(`${AGENT}chat\\/pending-approvals$`);
const PENDING_SEND = new RegExp(`${AGENT}chat\\/pending-approvals\\/[0-9a-f]{16}$`);
// An Expert's routines: the phone lists them and turns one on or off, never edits nor deletes (the route refuses
// an edit carrying BEARER_HEADER).
const ROUTINES = new RegExp(`${AGENT}routines$`);
const ROUTINE = new RegExp(`${AGENT}routines\\/${ID}$`);
// What a routine may send on its own: the phone reads it and withdraws it (Leslie, 17/12), never widens it (that
// agreement is signed on the web, with the prompt it covers).
const SEND_PERMISSIONS = new RegExp(`${AGENT}routines\\/send-permissions$`);
const SEND_PERMISSION = new RegExp(`${AGENT}routines\\/${ID}\\/send-permission$`);
// A deliverable from the phone, as the web's Livrables: deleting one file (the route keeps the phone inside
// Livrables/<Expert>/, see `phoneMayDelete`) and finding the conversation that wrote it (« Modifier avec »).
const FILES = new RegExp(`${AGENT}files$`);
const FILE_ORIGIN = new RegExp(`${AGENT}files\\/origin$`);

/** Set by the proxy on a request it let in with the phone's token; a route narrows what such a request may do. */
export const BEARER_HEADER = "x-yelema-bearer";

/** A routine PATCH: the phone's token may only flip `enabled`; a cookie session may also edit. */
export const routinePatchAllowed = (headers: Headers, body: object): boolean =>
  !headers.has(BEARER_HEADER) || typeof (body as { enabled?: unknown }).enabled === "boolean";

export const bearerRoute = (method: string, pathname: string): boolean =>
  ((method === "GET" || method === "HEAD") && (READ.test(pathname) || BUZZ_READ.test(pathname))) ||
  (method === "POST" && (WRITE.test(pathname) || BUZZ_WRITE.test(pathname) || UPLOAD_WRITE.test(pathname))) ||
  ((method === "PATCH" || method === "DELETE") && SESSION_EDIT.test(pathname)) ||
  ((method === "GET" || method === "HEAD") && PENDING_SENDS.test(pathname)) ||
  (method === "POST" && PENDING_SEND.test(pathname)) ||
  ((method === "GET" || method === "HEAD") && ROUTINES.test(pathname)) ||
  (method === "PATCH" && ROUTINE.test(pathname)) ||
  ((method === "GET" || method === "HEAD") && (SEND_PERMISSIONS.test(pathname) || FILE_ORIGIN.test(pathname))) ||
  (method === "DELETE" && (SEND_PERMISSION.test(pathname) || FILES.test(pathname)));

/** A delete the phone's token asks for: one file inside an Expert's folder of Livrables, never the root; on a team
 * instance (`seat`), only inside the member's own folder. Whether the path is a folder is checked by `phoneDeletesFile`. */
export const phoneMayDelete = (path: string, seat?: string | null): boolean =>
  /^~\/Livrables\/[^/]+\/(?:[^/]+\/)*[^/]+\.[A-Za-z0-9]{1,8}$/.test(path) &&
  !path.split("/").some((x) => x === "." || x === ".." || x.startsWith(".")) &&
  (!seat || path.startsWith(`~/Livrables/${seat}/`));

/** True when `path` is listed in its parent folder (`entries`) as a file or a link, never a folder (`Salon.2026`). */
export const phoneDeletesFile = (entries: readonly Pick<FileEntry, "name" | "type">[], path: string): boolean => {
  const name = path.slice(path.lastIndexOf("/") + 1);
  return entries.some((e) => e.name === name && (e.type === "file" || e.type === "symlink"));
};

export interface BearerRequest {
  method: string;
  pathname: string;
  hasCookieSession: boolean;
  authorization: string | null;
  workspaceHeader: string | null;
  /** The workspace this request is pinned to; undefined only in the legacy single-database mode. */
  workspace: string | undefined;
}

export type BearerDecision =
  | null
  | { refuse: { status: 401 | 404; code: string; message: string } }
  | { session: { accessToken: string; refreshToken: string; expiresAt: number } };

/** null: not a bearer request, the usual gate decides. Otherwise the session to read it with, or a refusal. */
export async function bearerDecision(r: BearerRequest, verify: (token: string) => Promise<VerifiedClaims | null>): Promise<BearerDecision> {
  if (r.hasCookieSession || !bearerRoute(r.method, r.pathname)) return null;
  const token = /^Bearer ([A-Za-z0-9._-]{20,8000})$/.exec(r.authorization?.trim() ?? "")?.[1];
  if (!token) return null;
  if (r.workspaceHeader && r.workspace && r.workspaceHeader.trim() !== r.workspace) {
    return { refuse: { status: 404, code: "not_found", message: "Cet espace n’existe pas." } };
  }
  const claims = await verify(token).catch(() => null);
  if (!claims) return { refuse: { status: 401, code: "unauthorized", message: "Sign in required" } };
  // No refresh token: the phone renews its own session, this server never does it for it.
  return { session: { accessToken: token, refreshToken: "", expiresAt: claims.exp } };
}
