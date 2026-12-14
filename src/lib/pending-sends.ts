// Sends an expert parked because nobody answered its approval card in time (image yelema-hermes I174/I178):
// read with GET /v1/pending-approvals, answered later with POST /v1/pending-approvals/{id}, outside any turn.
// Their text comes from the model: shown as text, never as HTML. No imports, so `node --test` runs it as is.

export type SendStatus = "pending" | "running" | "interrupted" | "done" | "failed" | "denied" | "expired";
export type SendChoice = "once" | "deny" | "always";

export interface PendingSend {
  id: string;
  sessionId: string;
  status: SendStatus;
  message: string;
  /** Of the parked call: sent back with « once », so what leaves is what the card showed. */
  fingerprint: string;
  /** ms since the epoch. */
  createdAt: number;
  expiresAt: number;
  result: string | null;
  /** Parked by a routine (image R8): its job, for « Toujours autoriser cette routine ». */
  routine: { job: string; name: string | null; consigneSha256?: string } | null;
  /** The recipients the guard stopped: what « Toujours » adds to the routine's agreement. */
  blocked: string[];
  /** The tool it would leave through (toolkit), when the instance names it. */
  channel: string | null;
}

const STATUSES: readonly SendStatus[] = ["pending", "running", "interrupted", "done", "failed", "denied", "expired"];
const SEND_ID = /^[0-9a-f]{16}$/;
const FINGERPRINT = /^[0-9a-f]{64}$/;
const MAX_MESSAGE = 8000;
const MAX_RESULT = 2000;

export const isSendId = (v: unknown): v is string => typeof v === "string" && SEND_ID.test(v);
export const isFingerprint = (v: unknown): v is string => typeof v === "string" && FINGERPRINT.test(v);
export const isSendChoice = (v: unknown): v is SendChoice => v === "once" || v === "deny" || v === "always";
const JOB = /^[A-Za-z0-9_-]{1,64}$/;
const RECIPIENT = /^[^\s<>"]{3,254}$/;
const MAX_BLOCKED = 20;
const isStatus = (v: unknown): v is SendStatus => typeof v === "string" && (STATUSES as readonly string[]).includes(v);

const obj = (v: unknown): Record<string, unknown> => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const cut = (v: unknown, max: number): string => {
  const s = typeof v === "string" ? v.trim() : "";
  return s.length > max ? `${s.slice(0, max)}…` : s;
};
const time = (v: unknown): number => {
  const t = typeof v === "string" ? Date.parse(v) : NaN;
  return Number.isFinite(t) ? t : 0;
};

/** The instance's list, checked row by row, oldest first; a row that cannot be answered or placed is dropped. */
export function parseSends(body: unknown): PendingSend[] {
  const rows: unknown[] = Array.isArray(obj(body).data) ? (obj(body).data as unknown[]) : [];
  const out: PendingSend[] = [];
  for (const raw of rows) {
    const r = obj(raw);
    const sessionId = typeof r.session_id === "string" ? r.session_id : "";
    if (!isSendId(r.id) || !isStatus(r.status) || !isFingerprint(r.fingerprint) || !sessionId || sessionId.length > 256) continue;
    out.push({
      id: r.id,
      sessionId,
      status: r.status,
      message: cut(r.message, MAX_MESSAGE) || "Votre Expert attend votre accord avant d’envoyer.",
      fingerprint: r.fingerprint,
      createdAt: time(r.created_at),
      expiresAt: time(r.expires_at),
      result: cut(r.result, MAX_RESULT) || null,
      ...routineOf(r),
    });
  }
  return out.sort((a, b) => a.createdAt - b.createdAt);
}

// The routine fields, as a string job or `{ job, nom }`; the recipients only when every one is readable.
function routineOf(r: Record<string, unknown>): Pick<PendingSend, "routine" | "blocked" | "channel"> {
  const raw = r.routine;
  const o = obj(raw);
  const job = typeof raw === "string" ? raw : (o.job ?? o.id);
  const name = cut(o.nom ?? o.name, 120) || null;
  // The prompt the routine ran with, when the instance says it: « Toujours » signs that one, not a later edit.
  const sha = typeof o.consigne_sha256 === "string" && FINGERPRINT.test(o.consigne_sha256) ? { consigneSha256: o.consigne_sha256 } : {};
  const list: unknown[] = Array.isArray(r.bloques) ? r.bloques : [];
  const blocked = list.every((x) => typeof x === "string" && RECIPIENT.test(x)) ? [...new Set(list as string[])].slice(0, MAX_BLOCKED) : [];
  const channel = typeof r.canal === "string" && /^[a-z_]{2,40}$/.test(r.canal) ? r.canal : null;
  return { routine: typeof job === "string" && JOB.test(job) ? { job, name, ...sha } : null, blocked, channel };
}

/**
 * What GET /v1/pending-approvals came to: the list, `null` when the instance (an older image) or the gateway in
 * front of it does not have the route — the app then shows nothing, as before — or "error" when it failed.
 */
export function listReply(http: number, raw: unknown): { sends: PendingSend[] | null } | "error" {
  if (http === 404 || http === 405 || http === 501) return { sends: null };
  return http >= 200 && http < 300 ? { sends: parseSends(raw) } : "error";
}

/** The status at `now`: a send still listed as waiting past its deadline no longer waits. */
export const statusAt = (s: PendingSend, now: number): SendStatus => (s.status === "pending" && s.expiresAt <= now ? "expired" : s.status);

const OPEN: readonly SendStatus[] = ["pending", "running", "interrupted"];
export const isHeld = (s: PendingSend, now: number): boolean => statusAt(s, now) === "pending";

/** What this app's route answers the browser after asking the instance: its HTTP status and a body without internals. */
export interface AnswerReply {
  http: number;
  body: { status: string; message?: string; in_thread?: boolean };
}

/** The instance's answer to POST /v1/pending-approvals/{id} (or the gateway's error shape), reduced to the contract. */
export function answerReply(http: number, raw: unknown): AnswerReply {
  const r = obj(raw);
  const error = obj(r.error);
  const code = [r.status, error.code, r.code].find((v): v is string => typeof v === "string" && /^[a-z_]{1,40}$/.test(v)) ?? "";
  if (http >= 200 && http < 300 && (code === "done" || code === "failed" || code === "denied")) {
    return { http: 200, body: { status: code, message: cut(r.message, MAX_RESULT), in_thread: r.in_thread === true } };
  }
  // The instance refused the agreement of « always » (signature, prompt changed): nothing left.
  if (http === 403) return { http: 409, body: { status: "unsigned" } };
  if (http === 409 || http === 404 || http === 400) return { http, body: { status: code || (http === 404 ? "unknown" : "error") } };
  // Anything else (a 2xx that names no outcome included): the app cannot tell whether the send left.
  return { http: 502, body: { status: "error" } };
}

export type AnswerOutcome =
  | { kind: "settled"; status: "done" | "failed" | "denied"; inThread: boolean; message: string | null }
  /** The card on screen is no longer the truth: read the list again. */
  | { kind: "stale"; note: string | null }
  /** Nothing happened: the same answer can be given again. */
  | { kind: "retry"; note: string }
  /** Cut before an answer: the send may have left. Read the list; never post again blindly. */
  | { kind: "unsure"; note: string };

export const UNSURE_NOTE = "Votre réponse n’a pas pu être confirmée. Vérifiez l’état de l’envoi avant de recommencer.";

/** What the member's click came to, from this app's route (`null`: the request never got an answer). */
export function answerOutcome(http: number | null, body: unknown): AnswerOutcome {
  const b = obj(body);
  const status = typeof b.status === "string" ? b.status : "";
  if (http !== null && http >= 200 && http < 300 && (status === "done" || status === "failed" || status === "denied")) {
    const message = typeof b.message === "string" && b.message.trim() ? b.message.trim() : null;
    return { kind: "settled", status, inThread: b.in_thread === true, message };
  }
  if (http === 409) {
    if (status === "session_busy") return { kind: "retry", note: "Votre Expert répond dans cette conversation. Réessayez dès qu’il a terminé." };
    if (status === "unavailable") return { kind: "retry", note: "L’envoi n’a pas pu être lancé. Réessayez dans un instant." };
    // Not signed by the back office (or refused by the instance): nothing left, the same answer can be given again.
    if (status === "unsigned") return { kind: "retry", note: `Rien n’est parti : ${typeof b.message === "string" && b.message.trim() ? b.message.trim() : "votre accord n’a pas pu être enregistré. Réessayez dans un instant."}` };
    if (status === "mismatch") return { kind: "stale", note: "Cette demande a changé. Relisez-la avant de répondre." };
    // Running, expired, or already settled: the list says which.
    return { kind: "stale", note: null };
  }
  if (http === 404) return { kind: "stale", note: "Cette demande n’existe plus." };
  if (http === 400) return { kind: "stale", note: "Cette demande n’a pas pu être traitée." };
  return { kind: "unsure", note: UNSURE_NOTE };
}

/** What the browser remembers of a click, until the list says the rest. */
export interface SendLocal {
  phase: "sending" | "retry" | "unsure" | "settled";
  choice?: SendChoice;
  note?: string | null;
}

export type SendCardState = SendStatus | "sending";

/** The card's state: never clickable unless the send still waits and no answer of ours is out or unconfirmed. */
export function cardOf(s: PendingSend, local: SendLocal | undefined, now: number): { state: SendCardState; clickable: boolean; note: string | null; recheck: boolean } {
  const status = statusAt(s, now);
  if (local?.phase === "sending") return { state: "sending", clickable: false, note: null, recheck: false };
  const unsure = local?.phase === "unsure";
  return { state: status, clickable: status === "pending" && !unsure, note: local?.note ?? null, recheck: unsure && status === "pending" };
}

/** The list after an answer, before it is read again. */
export function applyOutcome(list: readonly PendingSend[], id: string, o: AnswerOutcome): PendingSend[] {
  if (o.kind !== "settled") return list as PendingSend[];
  return list.map((s) => (s.id === id ? { ...s, status: o.status, ...(o.status === "failed" && o.message ? { result: o.message } : {}) } : s));
}

/** The click's trace on the card after its outcome. */
export function localAfter(o: AnswerOutcome, choice: SendChoice): SendLocal {
  if (o.kind === "settled") return { phase: "settled", choice, note: o.inThread || o.status === "failed" ? null : o.message };
  if (o.kind === "stale") return { phase: "settled", choice, note: o.note };
  return { phase: o.kind, choice, note: o.note };
}

/** After a successful read of the list: an unconfirmed answer becomes a plain note, the card follows the list. */
export function localsAfterRead(locals: Readonly<Record<string, SendLocal>>): Record<string, SendLocal> {
  const out: Record<string, SendLocal> = {};
  for (const [id, l] of Object.entries(locals)) out[id] = l.phase === "unsure" ? { ...l, phase: "retry" } : l;
  return out;
}

/**
 * The cards of one conversation, at its end: what still waits or runs, what the member just answered, and a
 * closed send only while the member has not written since (the list keeps closed ones 7 days).
 */
export function threadSends(list: readonly PendingSend[], sessionId: string | null, lastUserAt: number | null, touched: ReadonlySet<string>, now: number): PendingSend[] {
  if (!sessionId) return [];
  return list.filter((s) => s.sessionId === sessionId && (OPEN.includes(statusAt(s, now)) || touched.has(s.id) || (lastUserAt !== null && s.createdAt > lastUserAt)));
}

const firstLine = (message: string): string => message.trim().split("\n")[0]?.trim() ?? "";
// A parked send is created when its card runs out, give or take the wait itself.
const PARKED_WITHIN_MS = 10 * 60_000;

/**
 * True when an expired card of the turn is the same request as a send of the list (same action line, parked
 * around that card's deadline): the list's card takes its place. The two share no identifier.
 */
export function replacedBySend(card: { message: string; expiresAt: number; state: string }, sends: readonly PendingSend[], now: number): boolean {
  const expired = card.state === "expired" || (card.state === "pending" && card.expiresAt <= now);
  if (!expired) return false;
  const line = firstLine(card.message);
  return sends.some((s) => firstLine(s.message) === line && s.createdAt >= card.expiresAt - PARKED_WITHIN_MS);
}

/** When to read the list again for the cards of the turn: the next deadline to pass, and how many have expired. */
export function turnCardSignals(cards: readonly { state: string; expiresAt: number }[], now: number): { nextDeadline: number | null; expired: number } {
  let nextDeadline: number | null = null;
  let expired = 0;
  for (const c of cards) {
    if (c.state === "expired") expired += 1;
    else if (c.state === "pending" && c.expiresAt > now && (nextDeadline === null || c.expiresAt < nextDeadline)) nextDeadline = c.expiresAt;
  }
  return { nextDeadline, expired };
}

/**
 * « Toujours autoriser cette routine » is offered for a send a routine parked, through a known tool, when every
 * stopped recipient can be written into its agreement (`ok`: the recipient check of lib/routine-sends).
 */
export function alwaysOffer(s: Pick<PendingSend, "routine" | "blocked" | "channel">, ok: (recipient: string) => boolean): { routine: string | null; recipients: string[] } | null {
  if (!s.routine || !s.channel || !s.blocked.length || !s.blocked.every(ok)) return null;
  return { routine: s.routine.name, recipients: s.blocked };
}

/** The bell's rows for an expert's parked sends still waiting (same shape as lib/pending-approvals). */
export function heldApprovals(sends: readonly PendingSend[], agentId: string, profile: string | null, now: number) {
  return sends
    .filter((s) => isHeld(s, now))
    .map((s) => ({ requestId: `envoi-${s.id}`, sendId: s.id, agentId, profile, sessionId: s.sessionId, responseId: "", message: s.message, expiresAt: s.expiresAt, askedAt: s.createdAt }));
}

/** Sends a routine set aside since `since` and not announced yet: each is announced once. */
export function freshParked(sends: readonly PendingSend[], since: number, announced: ReadonlySet<string>, now: number): PendingSend[] {
  return sends.filter((s) => s.routine && isHeld(s, now) && s.createdAt >= since && !announced.has(s.id));
}
