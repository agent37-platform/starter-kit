// « À traiter »: what needs the member, read on the instance (yelema-hermes AT1, `GET /v1/a-traiter`): the Greffier's
// feed, parked sends, blocked Kanban tasks; plus the agreements a turn asks live (lib/pending-approvals). Texts come
// from a model: shown as text, never as HTML. No imports from `@/`, so `node --test` runs it as is.

import { blockReason } from "./nuit.ts";
import type { PendingApproval } from "./pending-approvals.ts";

export type InboxKind = "prevenir" | "demander" | "valider";
export type InboxSource = "greffier" | "expert" | "evenement" | "envoi" | "tache" | "veilleur";
export type InboxEtat = "traite" | "ignore";
export type InboxDecision = "accepte" | "renvoye";

export interface InboxItem {
  id: string;
  agentId: string;
  profile: string;
  kind: InboxKind;
  source: InboxSource;
  title: string;
  detail: string | null;
  /** ms since the epoch. */
  dueAt: number | null;
  createdAt: number;
  sessionId: string | null;
  /** https, or a path of this app. */
  link: string | null;
  /** A parked send: answered on its card (lib/pending-sends), never closed from here. */
  sendId: string | null;
}

const KINDS: readonly InboxKind[] = ["prevenir", "demander", "valider"];
const SOURCES: readonly InboxSource[] = ["greffier", "expert", "evenement", "envoi", "tache", "veilleur"];
const ITEM_ID = /^[A-Za-z0-9_.:-]{1,80}$/;
const SESSION_ID = /^[A-Za-z0-9_.:-]{1,128}$/;
const SEND_ID = /^[0-9a-f]{16}$/;
export const MAX_NOTE = 500;

export const isItemId = (v: unknown): v is string => typeof v === "string" && ITEM_ID.test(v);
export const isEtat = (v: unknown): v is InboxEtat => v === "traite" || v === "ignore";
export const isDecision = (v: unknown): v is InboxDecision => v === "accepte" || v === "renvoye";

const obj = (v: unknown): Record<string, unknown> => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const text = (v: unknown, max: number): string => (typeof v === "string" ? v.trim().slice(0, max) : "");
const time = (v: unknown): number | null => {
  const t = typeof v === "string" ? Date.parse(v) : NaN;
  return Number.isFinite(t) ? t : null;
};
const safeLink = (v: unknown): string | null => {
  const s = text(v, 500);
  return /^(https:\/\/[^\s]+|\/(?![/\\])[^\s]*)$/.test(s) ? s : null;
};

/** One profile's list from the instance, checked row by row; a row that cannot be shown or acted on is dropped. */
export function parseInbox(body: unknown, agentId: string, profile: string): InboxItem[] {
  const rows: unknown[] = Array.isArray(obj(body).data) ? (obj(body).data as unknown[]) : [];
  const out: InboxItem[] = [];
  for (const raw of rows.slice(0, 100)) {
    const r = obj(raw);
    const kind = r.kind as InboxKind;
    const source = r.source as InboxSource;
    const title = text(r.titre, 200);
    const createdAt = time(r.cree_le);
    if (!isItemId(r.id) || !KINDS.includes(kind) || !SOURCES.includes(source) || !title || createdAt === null || r.etat !== "ouvert") continue;
    // A parked send (an event's turn included, E2): answered on its card, never closed from here.
    const sendId = kind === "valider" && typeof r.envoi_id === "string" && SEND_ID.test(r.envoi_id) ? r.envoi_id : null;
    if (source === "envoi" && !sendId) continue;
    out.push({
      id: r.id,
      agentId,
      profile,
      kind,
      source,
      title,
      detail: text(r.detail, 500) || null,
      dueAt: time(r.echeance),
      createdAt,
      sessionId: typeof r.session_id === "string" && SESSION_ID.test(r.session_id) ? r.session_id : null,
      link: safeLink(r.lien),
      sendId,
    });
  }
  return out;
}

/** What the instance answered: its items, `null` without the route (an older image, the gateway in front), or "error". */
export function inboxReply(http: number, raw: unknown, agentId: string, profile: string): { items: InboxItem[] | null } | "error" {
  if (http === 404 && obj(obj(raw).error).code === "profile_not_found") return { items: [] };
  if (http === 404 || http === 405 || http === 501) return { items: null };
  return http >= 200 && http < 300 ? { items: parseInbox(raw, agentId, profile) } : "error";
}

/** What the instance answered to a close: the browser's status. A parked send is answered on its card (409). */
export function closeReply(http: number): { http: number; status: "ok" | "unknown" | "on_card" | "error" } {
  if (http >= 200 && http < 300) return { http: 200, status: "ok" };
  if (http === 404) return { http: 404, status: "unknown" };
  if (http === 409) return { http: 409, status: "on_card" };
  return { http: 502, status: "error" };
}

/** A parked send of the list, in the shape the bell answers (same `requestId` as lib/pending-sends `heldApprovals`). */
export function asApproval(i: InboxItem): PendingApproval {
  return { requestId: `envoi-${i.sendId}`, sendId: i.sendId ?? undefined, agentId: i.agentId, profile: i.profile, sessionId: i.sessionId, responseId: "", message: i.detail ?? i.title, expiresAt: i.dueAt ?? 0, askedAt: i.createdAt };
}

export interface Inbox {
  /** Agreements and parked sends: answered through their own flow (ApprovalRow). */
  approvals: PendingApproval[];
  /** Everything else, by kind. */
  groups: { kind: InboxKind; items: InboxItem[] }[];
  count: number;
}

const GROUP_ORDER: readonly InboxKind[] = ["valider", "demander", "prevenir"];
export const KIND_LABEL: Record<InboxKind, string> = { valider: "À valider", demander: "Questions", prevenir: "Pour information" };
export const SOURCE_LABEL: Record<InboxSource, string> = { greffier: "Suivi des engagements", expert: "Expert", evenement: "Événement", envoi: "Envoi", tache: "Tâche bloquée", veilleur: "Veille" };

const dueFirst = (a: { dueAt: number | null; createdAt: number }, b: { dueAt: number | null; createdAt: number }): number =>
  (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity) || b.createdAt - a.createdAt;

/**
 * The inbox: the live agreements, then the instance's parked sends not already among them (same send, two readers),
 * then the rest grouped by kind, each due date first then newest. A blocked task the engine stopped reads as such.
 */
export function mergeInbox(items: readonly InboxItem[], live: readonly PendingApproval[], now: number): Inbox {
  const approvals = live.filter((p) => p.expiresAt > now);
  const known = new Set(approvals.map((p) => p.requestId));
  for (const i of items) {
    if (!i.sendId || (i.dueAt !== null && i.dueAt <= now)) continue;
    const p = asApproval(i);
    if (known.has(p.requestId)) continue;
    approvals.push(p);
    known.add(p.requestId);
  }
  approvals.sort((a, b) => a.expiresAt - b.expiresAt || b.askedAt - a.askedAt);
  const rest = items.filter((i) => !i.sendId).map((i) => (i.source === "tache" ? { ...i, detail: blockReason(i.detail) } : i));
  const groups = GROUP_ORDER.map((kind) => ({ kind, items: rest.filter((i) => i.kind === kind).sort(dueFirst) })).filter((g) => g.items.length);
  return { approvals, groups, count: approvals.length + rest.length };
}

export type InboxAction = "repondre" | "ouvrir" | "lien" | "fait" | "accepter" | "corriger" | "ignorer";

/** The buttons of a row, in order: a link only when there is no conversation to open. */
export function actionsOf(i: InboxItem): InboxAction[] {
  const open: InboxAction[] = i.sessionId ? ["ouvrir"] : i.link ? ["lien"] : [];
  if (i.kind === "valider") return ["accepter", "corriger", ...open, "ignorer"];
  if (i.kind === "demander") return ["repondre", ...open, "ignorer"];
  return [...open, "fait", "ignorer"];
}

/**
 * Where an answer goes: the item's conversation when it has one (the member sends it there), else a new one that
 * names what it answers. Always the chat's own send: no turn is started from here.
 */
export function answerDraft(i: Pick<InboxItem, "sessionId" | "title">, answer: string): { sessionId: string | null; text: string } {
  const a = answer.trim();
  return i.sessionId ? { sessionId: i.sessionId, text: a } : { sessionId: null, text: `À propos de « ${i.title} » : ${a}` };
}

/** « En retard », « Aujourd’hui, 14:00 », « Demain, 09:00 », « Le 21 déc. » (UTC: Abidjan's time all year, as the routines). */
export function dueText(dueAt: number | null, now: number): { text: string; late: boolean } | null {
  if (dueAt === null) return null;
  if (dueAt <= now) return { text: "En retard", late: true };
  const day = (t: number) => Math.floor(t / 86_400_000);
  const hour = new Date(dueAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
  const d = day(dueAt) - day(now);
  if (d === 0) return { text: `Aujourd’hui, ${hour}`, late: false };
  if (d === 1) return { text: `Demain, ${hour}`, late: false };
  return { text: `Le ${new Date(dueAt).toLocaleDateString("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" })}`, late: false };
}

/** The badge: nothing at 0, « 99+ » past 99. */
export const badgeText = (n: number): string | null => (n <= 0 ? null : n > 99 ? "99+" : String(n));
