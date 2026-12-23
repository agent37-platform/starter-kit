import { isBotProvider, type BotProvider } from "./bots.ts";
import { isObject } from "./json.ts";
import { MEETING_PLATFORMS, type MeetingLink, type MeetingPlatform } from "./link.ts";
import { isHexColor } from "./minutes-palette.ts";

export const MEETING_PHASES = ["scheduled", "joining", "waiting", "in_meeting", "processing", "writing", "not_admitted", "failed", "empty"] as const;
export type MeetingPhase = (typeof MEETING_PHASES)[number];

export const ACTIVE_PHASES: ReadonlySet<MeetingPhase> = new Set<MeetingPhase>(["scheduled", "joining", "waiting", "in_meeting", "processing"]);

export const SENDER_KINDS = ["expert", "connected"] as const;
export type SenderKind = (typeof SENDER_KINDS)[number];

export interface Requester {
  name: string | null;
  email: string | null;
}

export type Pronoun = "elle" | "il";

export interface ScheduledEvent {
  key: string;
  title: string | null;
  start: string;
  end: string | null;
}

export interface Byline {
  expert: string;
  pronoun: Pronoun | null;
  owner: string | null;
  company: string | null;
  logo: string | null;
  color: string | null;
  photo: string | null;
  title: string | null;
}

export interface Delivery {
  id: string;
  at: string;
  sender: SenderKind;
  from: string | null;
  to: string[];
}

export interface DeliveryFailure {
  at: string;
  reason: string;
  /** Failed sends in a row for this meeting (automatic retries stop at 3). */
  tries?: number;
}

/** Where a meeting was asked from when it is not the member's own invitation: a salon call, with the salon's name. */
export interface MeetingOrigin {
  kind: "salon";
  name: string;
}

const MAX_ORIGIN_NAME = 120;

/** The origin if it is a salon with a name of `MAX_ORIGIN_NAME` characters at most; null otherwise. */
export function parseMeetingOrigin(v: unknown): MeetingOrigin | null {
  if (!isObject(v) || v.kind !== "salon" || typeof v.name !== "string") return null;
  const name = v.name.replace(/\s+/g, " ").trim();
  return name && Array.from(name).length <= MAX_ORIGIN_NAME ? { kind: "salon", name } : null;
}

export interface MeetingRecord {
  version: 1;
  id: string;
  link: string;
  platform: MeetingPlatform;
  botId: string | null;
  /** The service of `botId`; null without a bot. Absent beside a bot: MeetStream. */
  botProvider: BotProvider | null;
  phase: MeetingPhase;
  createdAt: string;
  joinedAt: string | null;
  endedAt: string | null;
  participants: string[];
  requester: Requester;
  byline: Byline | null;
  event: ScheduledEvent | null;
  /** Null for a meeting the member invited the expert to. */
  origin: MeetingOrigin | null;
  sessionId: string | null;
  askedAt: string | null;
  askFailed: boolean;
  pending: Delivery | null;
  deliveries: Delivery[];
  lastFailure: DeliveryFailure | null;
}

export const RECORD_FILE = ".reunion.json";
export const RECORD_MAX_BYTES = 64 * 1024;
export const MAX_PARTICIPANTS = 200;
export const MAX_RECIPIENTS = 50;
const MAX_DELIVERIES = 20;

const MEETING_ID = /^\d{6}-\d{6}$/;
const BOT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SESSION_ID = /^[A-Za-z0-9_-]{1,128}$/;
const OPAQUE_KEY = /^[A-Za-z0-9_-]{16,64}$/;
const EMAIL = /^[^\s@<>()",;:]{1,64}@[^\s@<>()",;:]{1,255}\.[^\s@<>()",;:]{2,63}$/;

export const isMeetingId = (value: unknown): value is string => typeof value === "string" && MEETING_ID.test(value);
export const isBotId = (value: unknown): value is string => typeof value === "string" && BOT_ID.test(value);
export const isSessionId = (value: unknown): value is string => typeof value === "string" && SESSION_ID.test(value);
export const isOpaqueKey = (value: unknown): value is string => typeof value === "string" && OPAQUE_KEY.test(value);
export const isEmail = (value: unknown): value is string => typeof value === "string" && value.length <= 320 && EMAIL.test(value);

const two = (n: number) => String(n).padStart(2, "0");

export function meetingIdAt(at: Date): string {
  return `${two(at.getUTCFullYear() % 100)}${two(at.getUTCMonth() + 1)}${two(at.getUTCDate())}-${two(at.getUTCHours())}${two(at.getUTCMinutes())}${two(at.getUTCSeconds())}`;
}

export function newMeetingRecord(id: string, link: MeetingLink, requester: Requester, byline: Byline, at: Date, event: ScheduledEvent | null = null, origin: MeetingOrigin | null = null): MeetingRecord {
  return {
    version: 1,
    id,
    link: link.url,
    platform: link.platform,
    botId: null,
    botProvider: null,
    phase: event ? "scheduled" : "joining",
    createdAt: at.toISOString(),
    joinedAt: null,
    endedAt: null,
    participants: [],
    requester,
    byline,
    event,
    origin,
    sessionId: null,
    askedAt: null,
    askFailed: false,
    pending: null,
    deliveries: [],
    lastFailure: null,
  };
}

export const serializeRecord = (record: MeetingRecord): string => `${JSON.stringify(record, null, 2)}\n`;

/** The service of the meeting's bot: MeetStream when the record names none. */
export const providerOf = (record: Pick<MeetingRecord, "botProvider">): BotProvider => record.botProvider ?? "meetstream";

/** A record's `botProvider`: null without a bot, MeetStream when absent beside a bot, undefined when invalid. */
function botProviderOf(botId: unknown, v: unknown): BotProvider | null | undefined {
  if (botId === null) return null;
  if (v === undefined || v === null) return "meetstream";
  return isBotProvider(v) ? v : undefined;
}

const date = (v: unknown): string | null | undefined => (v === null ? null : typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : undefined);
const shortText = (v: unknown, max: number): string | null | undefined => (v === null ? null : typeof v === "string" && v.length <= max ? v : undefined);
const absent = (v: unknown) => v === undefined || v === null;

export const httpsUrl = (v: unknown): string | null =>
  typeof v === "string" && v.length <= 1000 && /^https:\/\/[^\s"'<>]+$/i.test(v) ? v : null;

function byline(v: unknown): Byline | null | undefined {
  if (absent(v)) return null;
  if (!isObject(v) || typeof v.expert !== "string" || !v.expert.trim() || v.expert.length > 100) return undefined;
  const owner = shortText(v.owner ?? null, 200);
  const company = shortText(v.company ?? null, 200);
  const pronoun = v.pronoun === "elle" || v.pronoun === "il" ? v.pronoun : null;
  if (owner === undefined || company === undefined) return undefined;
  return {
    expert: v.expert,
    pronoun,
    owner,
    company,
    logo: httpsUrl(v.logo),
    color: isHexColor(v.color) ? v.color : null,
    photo: httpsUrl(v.photo),
    title: shortText(v.title ?? null, 200) ?? null,
  };
}

export function parseDelivery(v: unknown): Delivery | null {
  if (!isObject(v) || !isOpaqueKey(v.id) || !date(v.at) || !SENDER_KINDS.includes(v.sender as SenderKind) || !Array.isArray(v.to)) return null;
  const from = v.from === null || v.from === undefined ? null : isEmail(v.from) ? v.from : undefined;
  const to = v.to.filter(isEmail).slice(0, MAX_RECIPIENTS);
  if (from === undefined || !to.length) return null;
  return { id: v.id, at: v.at as string, sender: v.sender as SenderKind, from, to };
}

const EVENT_KEY = /^(?:google|outlook):[A-Za-z0-9_=+/@.-]{1,512}$/;

export const isEventKey = (v: unknown): v is string => typeof v === "string" && EVENT_KEY.test(v);

function eventOf(v: unknown): ScheduledEvent | null {
  if (!isObject(v) || !isEventKey(v.key) || !date(v.start)) return null;
  const title = shortText(v.title ?? null, 300);
  const end = date(v.end ?? null);
  return title === undefined || end === undefined ? null : { key: v.key, title, start: v.start as string, end };
}

function failure(v: unknown): DeliveryFailure | null {
  if (!isObject(v) || !date(v.at) || typeof v.reason !== "string" || !v.reason.trim()) return null;
  const tries = typeof v.tries === "number" && Number.isInteger(v.tries) && v.tries > 0 ? Math.min(v.tries, 99) : undefined;
  return { at: v.at as string, reason: v.reason.slice(0, 500), ...(tries ? { tries } : {}) };
}

export function parseMeetingRecord(body: string): MeetingRecord | null {
  if (body.length > RECORD_MAX_BYTES) return null;
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    return null;
  }
  if (!isObject(data) || data.version !== 1) return null;
  const d = data;
  if (!isMeetingId(d.id) || typeof d.link !== "string" || d.link.length > 2048) return null;
  if (!MEETING_PLATFORMS.includes(d.platform as MeetingPlatform)) return null;
  if (!MEETING_PHASES.includes(d.phase as MeetingPhase)) return null;
  if (d.botId !== null && !isBotId(d.botId)) return null;
  const botProvider = botProviderOf(d.botId, d.botProvider);
  if (botProvider === undefined) return null;
  if (d.sessionId !== null && !isSessionId(d.sessionId)) return null;
  if (typeof d.askFailed !== "boolean" || !Array.isArray(d.participants) || !isObject(d.requester)) return null;
  const createdAt = date(d.createdAt);
  const joinedAt = date(d.joinedAt);
  const endedAt = date(d.endedAt);
  const askedAt = date(d.askedAt);
  const name = shortText(d.requester.name, 200);
  const email = d.requester.email === null ? null : isEmail(d.requester.email) ? d.requester.email : undefined;
  const signature = byline(d.byline);
  if (!createdAt || joinedAt === undefined || endedAt === undefined || askedAt === undefined) return null;
  if (name === undefined || email === undefined || signature === undefined) return null;
  const participants = d.participants
    .filter((p): p is string => typeof p === "string" && p.length > 0 && p.length <= 200)
    .slice(0, MAX_PARTICIPANTS);
  const deliveries = (Array.isArray(d.deliveries) ? d.deliveries : []).flatMap((x) => parseDelivery(x) ?? []).slice(-MAX_DELIVERIES);
  return {
    version: 1,
    id: d.id,
    link: d.link,
    platform: d.platform as MeetingPlatform,
    botId: d.botId as string | null,
    botProvider,
    phase: d.phase as MeetingPhase,
    createdAt,
    joinedAt,
    endedAt,
    participants,
    requester: { name, email },
    byline: signature,
    event: absent(d.event) ? null : eventOf(d.event),
    origin: absent(d.origin) ? null : parseMeetingOrigin(d.origin),
    sessionId: d.sessionId as string | null,
    askedAt,
    askFailed: d.askFailed,
    pending: absent(d.pending) ? null : parseDelivery(d.pending),
    deliveries,
    lastFailure: absent(d.lastFailure) ? null : failure(d.lastFailure),
  };
}

export const withDelivery = (record: MeetingRecord, delivery: Delivery): MeetingRecord => ({
  ...record,
  pending: null,
  lastFailure: null,
  deliveries: [...record.deliveries, delivery].slice(-MAX_DELIVERIES),
});
