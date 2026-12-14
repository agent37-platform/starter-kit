// What a row of an expert's E-mails tab shows and which rows a filter keeps, and which of the company's
// connected accounts can serve as the expert's box. Pure, so `node --test` runs it as is.
import { accountState } from "./connection-accounts.ts";
import type { MailInbox, MailSummary } from "./mail.ts";
import type { IntegrationConnection } from "./types.ts";

export type MailStatus = "sent" | "draft" | "failed";
export type MailFilter = "all" | "received" | "sent" | "routines";

export const MAIL_STATUS_LABELS: Record<MailStatus, string> = {
  sent: "Parti",
  draft: "Brouillon",
  failed: "Pas parti",
};

/** Said when a mail did not leave and the back office gave no reason. */
export const FAIL_REASON_FALLBACK = "Le mail n’a pas pu partir.";

const sentLabel = (m: Pick<MailSummary, "labels">): boolean => m.labels.includes("sent");

/** Written by the expert (sent, draft or failed) rather than received. */
export const isOutgoing = (m: Pick<MailSummary, "labels" | "status">): boolean => m.status !== undefined || sentLabel(m);

/** Where a mail of the expert stands: its `status`, else « Parti » for a sent one; null for a received mail. */
export function mailStatus(m: Pick<MailSummary, "labels" | "status">): MailStatus | null {
  if (m.status) return m.status;
  return sentLabel(m) ? "sent" : null;
}

/** Why a mail did not leave, in one sentence; null when it did, or was not written by the expert. */
export function failReason(m: Pick<MailSummary, "labels" | "status" | "failReason">): string | null {
  if (mailStatus(m) !== "failed") return null;
  const said = m.failReason?.trim();
  return said || FAIL_REASON_FALLBACK;
}

/** « Lus par ses routines » shows only when the back office marks at least one mail so. */
export const hasRoutineReads = (list: readonly Pick<MailSummary, "readByRoutine">[]): boolean => list.some((m) => m.readByRoutine === true);

/** The rows a tab and a routine chip keep, in their order. */
export function filterMails<T extends Pick<MailSummary, "labels" | "status" | "routine" | "readByRoutine">>(
  list: readonly T[],
  filter: MailFilter,
  routineId: string | null = null
): T[] {
  return list.filter((m) => {
    if (routineId && m.routine?.id !== routineId) return false;
    if (filter === "all") return true;
    if (filter === "routines") return m.readByRoutine === true;
    return (filter === "sent") === isOutgoing(m);
  });
}

/** The name of a routine among the mails, to say which one the list is filtered on. */
export function routineName(list: readonly Pick<MailSummary, "routine">[], routineId: string): string | null {
  return list.find((m) => m.routine?.id === routineId)?.routine?.name ?? null;
}

// ── Company boxes ───────────────────────────────────────────────────────────────────────────────────

export type MailProvider = "gmail" | "outlook";

export const PROVIDER_LABELS: Record<MailProvider, string> = { gmail: "Gmail", outlook: "Outlook" };

const provider = (slug: string | null | undefined): MailProvider | null => {
  const s = (slug || "").toLowerCase();
  return s === "gmail" || s === "outlook" ? s : null;
};

export interface CompanyBox {
  /** The connected account's id. */
  id: string;
  provider: MailProvider;
  address: string;
  /** First name (or the start of the address) of who connected it; null when unknown. */
  by: string | null;
}

/** First name of a person, else the part of their address before @. */
export function firstName(person: { email: string; name: string | null } | null | undefined): string | null {
  if (!person) return null;
  const name = person.name?.trim().split(/\s+/)[0];
  if (name) return name;
  const local = person.email.split("@")[0]?.trim();
  return local || null;
}

/** The Gmail and Outlook accounts that work and carry an address, once each, in the order given. */
export function companyBoxes(conns: readonly IntegrationConnection[]): CompanyBox[] {
  const out: CompanyBox[] = [];
  for (const c of conns) {
    const p = provider(c.toolkitSlug);
    const address = c.email?.trim().toLowerCase();
    if (!p || !address || !c.id || accountState(c) !== "active") continue;
    if (out.some((b) => b.address === address && b.provider === p)) continue;
    out.push({ id: c.id, provider: p, address, by: firstName(c.addedBy) });
  }
  return out;
}

/** « Gmail · branchée par Aïcha », or the provider alone. */
export const boxLine = (b: Pick<CompanyBox, "provider" | "by">): string => (b.by ? `${PROVIDER_LABELS[b.provider]} · branchée par ${b.by}` : PROVIDER_LABELS[b.provider]);

/** The inbox is one of the company's own boxes (Gmail or Outlook), not a Yelema address. */
export const isCompanyInbox = (i: Pick<MailInbox, "kind"> | null | undefined): boolean => i?.kind === "company";

// ── A row's words ───────────────────────────────────────────────────────────────────────────────────

/** "Koffi Yao <koffi@exemple.ci>" -> "Koffi Yao"; a bare address stays as it is. */
export function personName(header: string): string {
  const m = /^\s*"?([^"<]*?)"?\s*<[^<>]+>\s*$/.exec(header);
  return (m?.[1]?.trim() || header).trim();
}

/** Who a row names: the recipients of a mail the expert wrote (« Prosuma +2 »), else the sender. */
export function rowPerson(m: Pick<MailSummary, "from" | "to" | "labels" | "status">): string {
  if (!isOutgoing(m)) return personName(m.from);
  const [first, ...rest] = m.to;
  if (!first) return "(Sans destinataire)";
  return rest.length ? `${personName(first)} +${rest.length}` : personName(first);
}

const DAYS = ["Dim.", "Lun.", "Mar.", "Mer.", "Jeu.", "Ven.", "Sam."];
const MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const pad = (n: number) => String(n).padStart(2, "0");

/** When, as short as a mail list says it: « 08:42 » today, « Hier », « Ven. » this week, else « 3 déc. ». Local time. */
export function shortWhen(iso: string, now: Date = new Date()): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((day(now) - day(at)) / 86_400_000);
  if (days <= 0) return `${pad(at.getHours())}:${pad(at.getMinutes())}`;
  if (days === 1) return "Hier";
  if (days < 7) return DAYS[at.getDay()];
  return `${at.getDate()} ${MONTHS[at.getMonth()]}${at.getFullYear() !== now.getFullYear() ? ` ${at.getFullYear()}` : ""}`;
}
