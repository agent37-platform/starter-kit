import type { MeetingPlatform } from "./link.ts";
import type { MeetingMinutes } from "./minutes.ts";
import type { Byline, Delivery, DeliveryFailure, MeetingOrigin, MeetingRecord, ScheduledEvent } from "./record.ts";

export const MEETING_STATUSES = [
  "scheduled",
  "joining",
  "waiting",
  "in_meeting",
  "processing",
  "writing",
  "stalled",
  "to_send",
  "sending",
  "sent",
  "not_admitted",
  "failed",
  "empty",
] as const;
export type MeetingStatus = (typeof MEETING_STATUSES)[number];

export const STALL_AFTER_MS = 60 * 60 * 1000;
export const SENDING_TIMEOUT_MS = 20 * 60 * 1000;
export const JOIN_ABANDONED_AFTER_MS = 10 * 60 * 1000;

export interface MeetingView {
  id: string;
  link: string;
  platform: MeetingPlatform;
  status: MeetingStatus;
  createdAt: string;
  joinedAt: string | null;
  endedAt: string | null;
  participants: string[];
  minutes: MeetingMinutes | null;
  byline: Byline | null;
  event: ScheduledEvent | null;
  origin: MeetingOrigin | null;
  deliveries: Delivery[];
  lastFailure: DeliveryFailure | null;
}

export interface MeetingPage {
  items: MeetingView[];
  next: string | null;
}

const ONGOING: ReadonlySet<MeetingStatus> = new Set<MeetingStatus>(["joining", "waiting", "in_meeting", "processing", "writing", "sending"]);
const PRESENT: ReadonlySet<MeetingStatus> = new Set<MeetingStatus>(["joining", "waiting", "in_meeting"]);
const READY: ReadonlySet<MeetingStatus> = new Set<MeetingStatus>(["to_send", "sent"]);

export const isOngoing = (status: MeetingStatus): boolean => ONGOING.has(status);
export const isUpcoming = (status: MeetingStatus): boolean => status === "scheduled";
export const isPresent = (status: MeetingStatus): boolean => PRESENT.has(status);
export const isReady = (status: MeetingStatus): boolean => READY.has(status);

const olderThan = (iso: string | null, ms: number, now: number) => iso === null || now - Date.parse(iso) > ms;

export const pendingExpired = (record: MeetingRecord, now: number): boolean => record.pending !== null && olderThan(record.pending.at, SENDING_TIMEOUT_MS, now);

// An agenda meeting whose bot was never booked (MeetStream unreachable, no key) never had the expert in it: not a failure to show.
export const neverBooked = (record: MeetingRecord): boolean => record.phase === "failed" && !record.botId && record.event !== null;

export function meetingStatus(record: MeetingRecord, minutes: MeetingMinutes | null, now: number): MeetingStatus {
  if (record.phase === "joining" && !record.botId && olderThan(record.createdAt, JOIN_ABANDONED_AFTER_MS, now)) return "failed";
  if (record.phase !== "writing") return record.phase;
  if (minutes) {
    if (record.pending && !pendingExpired(record, now)) return "sending";
    return record.deliveries.length ? "sent" : "to_send";
  }
  return record.askFailed || olderThan(record.askedAt, STALL_AFTER_MS, now) ? "stalled" : "writing";
}

export function meetingView(record: MeetingRecord, minutes: MeetingMinutes | null, now: number): MeetingView {
  return {
    id: record.id,
    link: record.link,
    platform: record.platform,
    status: meetingStatus(record, minutes, now),
    createdAt: record.createdAt,
    joinedAt: record.joinedAt,
    endedAt: record.endedAt,
    participants: record.participants,
    minutes,
    byline: record.byline,
    event: record.event,
    origin: record.origin,
    deliveries: record.deliveries,
    lastFailure: record.lastFailure,
  };
}
