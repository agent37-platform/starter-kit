// The ticket of a salon call: what the call message carries in the salon (the app has no database). Sealed with
// AES-256-GCM under a key derived from the resolver token: the browser can neither read nor forge it. The same
// checks apply when sealing and when opening, so a sealed ticket always opens until it expires. Pure: tested.
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { isBotProvider, type BotProvider } from "../meetings/bots.ts";
import { isProfileId } from "../profile-id.ts";
import { MAX_CALL_EXPERTS } from "./experts.ts";
import { CALL_HOURS } from "./view.ts";

const AAD = Buffer.from("yelema-salon-call-v1");
/** Names kept in a ticket, in characters. */
export const MAX_TICKET_NAME = 80;
const MAX_LINK = 2048;
const MAX_ID = 128;
const MAX_EMAIL = 254;
const MAX_COLOR = 16;
const BOT_ID = /^[A-Za-z0-9_-]{1,128}$/;
/** The largest sealed ticket: every field at its longest, names of 4-byte characters. */
export const MAX_TICKET = 17_408;

export interface CallBot {
  /** The bot's id at the call's service. */
  id: string;
  /** The Expert's name. */
  name: string;
  /** Its owner's name. */
  owner: string | null;
  /** The Expert's Hermes profile; absent in a ticket sealed without it. */
  profile?: string;
}

export interface CallTicket {
  /** Workspace. */
  workspace: string;
  salon: string;
  /** Call id: the bots' `call` attribute. */
  call: string;
  link: string;
  /** Member who launched it. */
  by: string;
  /** Launch, in ms. */
  at: number;
  bots: CallBot[];
  /** Experts whose bot could not be created. */
  failed: string[];
  /** The launcher's notetaker, sent once an Expert is in the meeting; null when the launcher has none. */
  notes: TicketNotes | null;
  /** The service the Experts joined with; absent from the sealed ticket: MeetStream. */
  provider: BotProvider;
}

/** What sending the launcher's notetaker takes, kept from the launch. */
export interface TicketNotes {
  /** The launcher's instance. */
  agent: string;
  /** The notetaker's profile on it. */
  profile: string;
  /** The launcher. */
  user: string;
  /** The notetaker's name. */
  name: string;
  /** The salon's name, shown on the meeting in the notetaker's list; null in a ticket sealed before it was kept. */
  salon: string | null;
  /** True when the notetaker is one of the salon's Experts: sent at the launch, it also speaks. False in a ticket sealed before. */
  speaks: boolean;
  /** The launcher and their company, as the notetaker's consent message and minutes name them. */
  requester: { name: string | null; email: string | null; company: string | null; logo: string | null; color: string | null };
}

/** A name as a ticket keeps it: `MAX_TICKET_NAME` characters at most. */
export const ticketName = (name: string): string => Array.from(name.trim()).slice(0, MAX_TICKET_NAME).join("");

/** The ticket key; null without a resolver token of 16 characters at least (calls are then off). */
export function callKey(secret: string | undefined): Buffer | null {
  const s = secret?.trim();
  return s && s.length >= 16 ? Buffer.from(hkdfSync("sha256", s, "yelema", "salon-call-v1", 32)) : null;
}

export const newCallId = (): string => randomBytes(12).toString("base64url");

const str = (v: unknown, max: number): v is string => typeof v === "string" && v.length > 0 && v.length <= max;
const name = (v: unknown): v is string => typeof v === "string" && v.length > 0 && Array.from(v).length <= MAX_TICKET_NAME;

function botOf(v: unknown): CallBot | null {
  if (!v || typeof v !== "object") return null;
  const b = v as Record<string, unknown>;
  if (!str(b.id, MAX_ID) || !BOT_ID.test(b.id) || !name(b.name)) return null;
  if (b.owner !== null && !name(b.owner)) return null;
  if (b.profile !== undefined && !(typeof b.profile === "string" && isProfileId(b.profile))) return null;
  return { id: b.id, name: b.name, owner: b.owner as string | null, ...(b.profile === undefined ? {} : { profile: b.profile }) };
}

const optional = (v: unknown, max: number): v is string | null => v === null || str(v, max);

/** The notetaker part: undefined when out of bounds. */
function notesOf(v: unknown): TicketNotes | null | undefined {
  if (v === null) return null;
  if (!v || typeof v !== "object") return undefined;
  const n = v as Record<string, unknown>;
  const r = n.requester as Record<string, unknown> | null;
  if (!str(n.agent, MAX_ID) || !str(n.profile, MAX_ID) || !str(n.user, MAX_ID) || !name(n.name) || !r || typeof r !== "object") return undefined;
  if (!(r.name === null || name(r.name)) || !optional(r.email, MAX_EMAIL) || !(r.company === null || name(r.company)) || !optional(r.logo, MAX_LINK) || !optional(r.color, MAX_COLOR)) return undefined;
  const salon = n.salon === undefined || n.salon === null ? null : name(n.salon) ? n.salon : undefined;
  if (salon === undefined) return undefined;
  if (n.speaks !== undefined && typeof n.speaks !== "boolean") return undefined;
  return {
    agent: n.agent,
    profile: n.profile,
    user: n.user,
    name: n.name,
    salon,
    speaks: n.speaks === true,
    requester: { name: r.name as string | null, email: r.email, company: r.company as string | null, logo: r.logo, color: r.color },
  };
}

/** The ticket if every field is within its bounds; null otherwise. Expiry is checked apart. */
function checked(t: Record<string, unknown>): CallTicket | null {
  if (!str(t.workspace, MAX_ID) || !str(t.salon, MAX_ID) || !str(t.call, 64) || !str(t.link, MAX_LINK) || !str(t.by, MAX_ID)) return null;
  if (typeof t.at !== "number" || !Number.isFinite(t.at)) return null;
  if (!Array.isArray(t.bots) || t.bots.length > MAX_CALL_EXPERTS || !Array.isArray(t.failed) || t.failed.length > MAX_CALL_EXPERTS) return null;
  const bots = t.bots.map(botOf);
  if (bots.some((b) => b === null) || !t.failed.every(name)) return null;
  const notes = notesOf(t.notes);
  if (notes === undefined) return null;
  const provider = t.provider === undefined ? "meetstream" : t.provider;
  if (!isBotProvider(provider)) return null;
  return { workspace: t.workspace, salon: t.salon, call: t.call, link: t.link, by: t.by, at: t.at, bots: bots as CallBot[], failed: t.failed as string[], notes, provider };
}

/** Seals a ticket; throws if it is out of bounds, since it could then never be opened. */
export function sealCall(key: Buffer, ticket: CallTicket): string {
  const valid = checked({ ...ticket });
  if (!valid) throw new Error("salon call ticket out of bounds");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv).setAAD(AAD);
  const body = Buffer.concat([cipher.update(JSON.stringify({ v: 1, ...valid }), "utf8"), cipher.final()]);
  const sealed = Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
  if (sealed.length > MAX_TICKET) throw new Error("salon call ticket too long");
  return sealed;
}

/** The ticket when intact and of the last `CALL_HOURS`; null for anything else. */
export function openCall(key: Buffer, raw: unknown, nowMs: number): CallTicket | null {
  if (typeof raw !== "string" || raw.length > MAX_TICKET || !/^[A-Za-z0-9_-]+$/.test(raw)) return null;
  try {
    const buf = Buffer.from(raw, "base64url");
    if (buf.length < 29) return null;
    const decipher = createDecipheriv("aes-256-gcm", key, buf.subarray(0, 12)).setAAD(AAD);
    decipher.setAuthTag(buf.subarray(12, 28));
    const t = JSON.parse(Buffer.concat([decipher.update(buf.subarray(28)), decipher.final()]).toString("utf8")) as Record<string, unknown>;
    if (t.v !== 1) return null;
    const ticket = checked(t);
    if (!ticket || ticket.at > nowMs + 60_000 || nowMs - ticket.at > CALL_HOURS * 3_600_000) return null;
    return ticket;
  } catch {
    return null;
  }
}
