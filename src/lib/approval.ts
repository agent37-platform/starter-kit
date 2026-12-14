// An approval the expert asks for during a turn (image yelema-hermes I65): `response.approval_requested`,
// answered by POST …/responses/{id}/approval. Its text comes from the model: shown as text, never as HTML.

export type ApprovalChoice = "once" | "always" | "deny";
// "replaced": the member wrote while it waited; the image (yelema-hermes L14) withdrew it, nothing left.
export type ApprovalState = "pending" | "sending" | "answered" | "expired" | "replaced";

export interface ApprovalRequest {
  requestId: string;
  message: string;
  choices: ApprovalChoice[];
  /** ms since the epoch; past it the instance has already refused. */
  expiresAt: number;
  state: ApprovalState;
  choice?: ApprovalChoice;
  /** Given by the app: the member already said yes in the « Envoyer » window. */
  auto?: boolean;
}

// Card texts the guard of the image builds for a send (yelema-context `garde_outils.py`), destination after.
// Only these are given on the member's behalf: a reply, a forward, a deletion or a batch keeps its card.
const AUTO_SENDS = [
  /^Envoyer un e-mail depuis la boîte de votre expert à (.+)$/,
  /^Envoyer un message avec (?:Gmail|Outlook) : (.+)$/,
  /^Écrire à quelqu'un sur WhatsApp ou LinkedIn : (.+)$/,
  /^Envoyer un message WhatsApp ou LinkedIn dans une discussion existante : (.+)$/,
];

const destinationOf = (message: string): string | null => {
  for (const re of AUTO_SENDS) {
    // The first line names the action; a preview of the e-mail may follow (mail-preview.ts).
    const m = re.exec(message.trim().split("\n")[0].trim());
    if (m) return m[1].trim();
  }
  return null;
};

/**
 * True when an approval asked during a turn may be given at once: the turn was sent by the « Envoyer » window
 * (its click is the agreement, Leslie 17/11), the request is one plain send, and every recipient it names is
 * one the window named.
 */
export function autoApproves(turnTexts: readonly string[], approvalMessage: string, isDialogSend: (t: string) => boolean): boolean {
  const dest = destinationOf(approvalMessage);
  if (!dest) return false;
  const asked = turnTexts.filter(isDialogSend).map((t) => t.split("\n")[0].toLowerCase());
  const parts = dest.split(",").map((p) => p.trim().toLowerCase()).filter(Boolean);
  return parts.length > 0 && asked.some((line) => parts.every((p) => named(line, p)));
}

// Whole recipient only: « a@b.c » is not named by « à a@b.ci ».
const named = (line: string, who: string): boolean => {
  const at = line.indexOf(` ${who}`);
  if (at < 0) return false;
  const after = line.charAt(at + who.length + 1);
  return after === "" || /[\s,;]/.test(after);
};

export const APPROVAL_CHOICES: readonly ApprovalChoice[] = ["once", "always", "deny"];
export const MODIFY_PREFIX = "Modifie plutôt : ";
// Room for the e-mail an approval shows whole (mail-preview.ts).
const MAX_MESSAGE = 8000;
const DEFAULT_WAIT_MS = 300_000;

export const isApprovalChoice = (v: unknown): v is ApprovalChoice => typeof v === "string" && (APPROVAL_CHOICES as readonly string[]).includes(v);

/** The event's data, checked; null when it names no request. */
export function parseApproval(data: Record<string, unknown>, now = Date.now()): ApprovalRequest | null {
  const requestId = typeof data.request_id === "string" ? data.request_id.trim() : "";
  if (!requestId || requestId.length > 256) return null;
  const raw = typeof data.message === "string" ? data.message.trim() : "";
  const message = raw.length > MAX_MESSAGE ? `${raw.slice(0, MAX_MESSAGE)}…` : raw;
  const listed: unknown[] = Array.isArray(data.choices) ? data.choices : [];
  const choices = APPROVAL_CHOICES.filter((c) => listed.includes(c));
  const expires = typeof data.expires_at === "string" ? Date.parse(data.expires_at) : NaN;
  return {
    requestId,
    message: message || "Votre Expert demande votre accord avant d’agir.",
    choices: choices.includes("once") && choices.includes("deny") ? choices : ["once", "deny"],
    expiresAt: Number.isFinite(expires) ? expires : now + DEFAULT_WAIT_MS,
    state: "pending",
  };
}

/** Adds a request once (a reattached stream replays it). */
export function addApproval(list: ApprovalRequest[] | undefined, a: ApprovalRequest): ApprovalRequest[] {
  const all = list ?? [];
  return all.some((x) => x.requestId === a.requestId) ? all : [...all, a];
}

/** Sets one request's state (and the choice made). */
export function settleApproval(list: ApprovalRequest[] | undefined, requestId: string, state: ApprovalState, choice?: ApprovalChoice): ApprovalRequest[] {
  return (list ?? []).map((a) => (a.requestId === requestId ? { ...a, state, ...(choice ? { choice } : {}) } : a));
}

/** Turn over: nothing still waiting can be answered any more. */
export function expireOpen(list: ApprovalRequest[] | undefined): ApprovalRequest[] | undefined {
  return list?.map((a) => (a.state === "pending" || a.state === "sending" ? { ...a, state: "expired" } : a));
}

/** The member wrote while these waited: the image withdrew them (yelema-hermes L14), the expert asks again if it still holds. */
export function replaceOpen(list: ApprovalRequest[] | undefined): ApprovalRequest[] | undefined {
  return list?.map((a) => (a.state === "pending" ? { ...a, state: "replaced" } : a));
}

export const hasOpenApproval = (list: ApprovalRequest[] | undefined): boolean => !!list?.some((a) => a.state === "pending");

export const isOpen = (a: ApprovalRequest, now = Date.now()): boolean => a.state === "pending" && now < a.expiresAt;

/** What a card is about, for its buttons and its closing line: a sending, a routine's right to send, or another action. */
export type ApprovalKind = "send" | "routine" | "delete" | "action";

const ROUTINE = /^(?:Laisser la routine|Ne plus laisser la routine|Changer les routines)\b/;
const SENDING = /^(?:Envoyer|Écrire|Répondre|Transférer|Réagir)\b/;
// A deletion (Leslie, 09/12: « Toujours autorisé » given three times, a new card anyway): « always » would only
// cover that one file, never the next, so a deletion offers none.
const DELETING = /^Supprimer\b/;

/** The « always » button of a request, by what it asks; none for a routine (its yes already holds) nor a deletion. */
export function alwaysLabel(kind: ApprovalKind): string | null {
  return kind === "send" ? "Toujours pour ce destinataire" : kind === "action" ? "Toujours autoriser" : null;
}

/** The « always » button outside the conversation: only when the request offers it, labelled by what it asks. */
export function offeredAlways(message: string, choices: readonly ApprovalChoice[] | undefined): string | null {
  return choices?.includes("always") ? alwaysLabel(approvalKind(message)) : null;
}

export function approvalKind(message: string): ApprovalKind {
  const head = message.trim().split("\n")[0].trim();
  if (ROUTINE.test(head)) return "routine";
  if (DELETING.test(head)) return "delete";
  return SENDING.test(head) ? "send" : "action";
}

/**
 * The cards of one reply, those asking the same thing made one (Leslie, 02/12: « une demande 2 fois sur la même
 * chose ! »): two tool calls of one turn may each wait for the same agreement. The card shown is the first one
 * still open, else the first; an answer goes to every open request of the group.
 */
export function groupApprovals(list: readonly ApprovalRequest[] | undefined, now = Date.now()): { lead: ApprovalRequest; ids: string[] }[] {
  const groups = new Map<string, ApprovalRequest[]>();
  for (const a of list ?? []) {
    const k = a.message.trim();
    groups.set(k, [...(groups.get(k) ?? []), a]);
  }
  return [...groups.values()].map((g) => ({
    lead: g.find((a) => isOpen(a, now)) ?? g.find((a) => a.state === "sending") ?? g[0],
    ids: g.filter((a) => isOpen(a, now)).map((a) => a.requestId),
  }));
}

/** The member's answer, once the instance replied: 409 means the request no longer waits. */
export function answerOutcome(status: number): ApprovalState | "error" {
  if (status >= 200 && status < 300) return "answered";
  return status === 409 ? "expired" : "error";
}

/**
 * What the member let the expert do without asking again (« Toujours… » on a card), once per action, latest first:
 * shown above the bar so a standing yes is never forgotten (idea taken from OpenBot, Leslie 03/12, A).
 */
export function standingApprovals(messages: readonly { approvals?: readonly ApprovalRequest[] }[], revoked: ReadonlySet<string> = new Set()): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (let i = messages.length - 1; i >= 0; i--) {
    for (const a of messages[i].approvals ?? []) {
      if (a.state !== "answered" || a.choice !== "always") continue;
      const line = a.message.trim().split("\n")[0].trim();
      if (line && !seen.has(line) && !revoked.has(line)) seen.add(line), out.push(line);
    }
  }
  return out;
}

/** The short name of a standing yes: « Mails à aicha@unifood.ci » rather than the guard's whole sentence. */
export function standingLabel(line: string): string {
  const mail = /^Envoyer un (?:message avec (?:Gmail|Outlook)|e-mail depuis la boîte de votre expert)(?: à| :) (.+)$/.exec(line);
  if (mail) return `Mails à ${mail[1]}`;
  const chat = /^(?:Écrire à quelqu'un sur WhatsApp ou LinkedIn|Envoyer un message WhatsApp ou LinkedIn dans une discussion existante) : (.+)$/.exec(line);
  if (chat) return `Messages à ${chat[1]}`;
  // A Drive folder or file is named by its id (« 1tosv8kOkXHYNG1TVHS6u1NxE7GUHT11z »): unreadable, so left out (Leslie, 10/12).
  const drive = /^(.+?) avec Google Drive : [A-Za-z0-9_-]{20,}$/.exec(line);
  if (drive) return `${drive[1]} dans un dossier Drive`;
  return line;
}

/**
 * How long the member still has to answer (Erium, 01/12: the agreement expired 48 min after the request and
 * nobody had seen a deadline). The hour stays put; the minutes left count down; « soon » under 5 minutes.
 */
export function timeLeft(expiresAt: number, now: number, timeZone?: string): { text: string; soon: boolean } | null {
  const ms = expiresAt - now;
  if (!Number.isFinite(ms) || ms <= 0) return null;
  const at = new Date(expiresAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone });
  const min = Math.ceil(ms / 60_000);
  // A parked send waits for days: the day says more than a count of hours.
  if (min >= 24 * 60) {
    const day = new Date(expiresAt).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone });
    return { text: `Répondez avant le ${day} à ${at}`, soon: false };
  }
  const left = ms < 60_000 ? "moins d’une minute" : min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${String(min % 60).padStart(2, "0")}` : ""}`;
  return { text: `Répondez avant ${at}, il reste ${left}`, soon: ms < 5 * 60_000 };
}
