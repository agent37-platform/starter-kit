import { isObject } from "./json.ts";
import type { AudienceChoice, SendRequest, SenderChoice } from "./audience.ts";

// The one rule a member sets in Réunions (Leslie, 02/12): who gets the compte rendu after every meeting,
// internal and external participants kept apart. The Expert reads the same file and never asks again.
export const SEND_RULE_FILE = ".envoi.json";
export const SEND_RULE_MAX_BYTES = 4 * 1024;

const ACCOUNT_ID = /^[A-Za-z0-9_-]{1,128}$/;

export interface SendRule {
  version: 1;
  auto: boolean;
  me: boolean;
  internal: boolean;
  external: boolean;
  sender: SenderChoice | null;
  updatedAt: string | null;
  updatedBy: string | null;
}

export const DEFAULT_SEND_RULE: SendRule = { version: 1, auto: false, me: true, internal: true, external: false, sender: null, updatedAt: null, updatedBy: null };

function senderOf(v: unknown): SenderChoice | null {
  if (!isObject(v)) return null;
  if (v.kind === "expert") return { kind: "expert" };
  if (v.kind === "connected" && typeof v.account === "string" && ACCOUNT_ID.test(v.account)) return { kind: "connected", account: v.account };
  return null;
}

const bool = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);

export function parseSendRule(body: string | null): SendRule {
  if (!body) return DEFAULT_SEND_RULE;
  let raw: unknown;
  try {
    raw = JSON.parse(body);
  } catch {
    return DEFAULT_SEND_RULE;
  }
  if (!isObject(raw)) return DEFAULT_SEND_RULE;
  return {
    version: 1,
    auto: bool(raw.auto, DEFAULT_SEND_RULE.auto),
    me: bool(raw.me, DEFAULT_SEND_RULE.me),
    internal: bool(raw.internal, DEFAULT_SEND_RULE.internal),
    external: bool(raw.external, DEFAULT_SEND_RULE.external),
    sender: senderOf(raw.sender),
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt.slice(0, 40) : null,
    updatedBy: typeof raw.updatedBy === "string" ? raw.updatedBy.slice(0, 200) : null,
  };
}

export type SendRuleChange = Pick<SendRule, "auto" | "me" | "internal" | "external" | "sender">;

export function parseSendRuleChange(raw: unknown): SendRuleChange | null {
  if (!isObject(raw)) return null;
  const { auto, me, internal, external } = raw;
  if (typeof auto !== "boolean" || typeof me !== "boolean" || typeof internal !== "boolean" || typeof external !== "boolean") return null;
  if (!me && !internal && !external) return null;
  const sender = raw.sender === null || raw.sender === undefined ? null : senderOf(raw.sender);
  if (raw.sender && !sender) return null;
  return { auto, me, internal, external, sender };
}

export const serializeSendRule = (rule: SendRule): string => `${JSON.stringify(rule, null, 2)}\n`;

export const ruleAudience = (rule: Pick<SendRule, "me" | "internal" | "external">): AudienceChoice => ({
  me: rule.me,
  company: rule.internal,
  participants: false,
  externals: rule.external,
  emails: [],
});

// A rule only sends by itself when it says « tout seul » and names a mailbox.
export function automaticRequest(rule: SendRule, timeZone: string): SendRequest | null {
  if (!rule.auto || !rule.sender || (!rule.me && !rule.internal && !rule.external)) return null;
  return { sender: rule.sender, audience: ruleAudience(rule), timeZone };
}

// What the pill in Réunions says: « moi + Mstudio », « tous les participants », « je valide ».
export function ruleSummary(rule: Pick<SendRule, "auto" | "me" | "internal" | "external">, company: string | null): string {
  if (!rule.auto) return "je valide à chaque fois";
  if (rule.internal && rule.external) return rule.me ? "moi + tous les participants" : "tous les participants";
  const parts = [rule.me ? "moi" : null, rule.internal ? company || "l’équipe" : null, rule.external ? "les externes" : null].filter(Boolean);
  return parts.join(" + ");
}
