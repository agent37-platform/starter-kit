// The meeting of a salon call: the Composio run that creates it now on the launcher's calendar (Meet with Google
// Agenda, Teams with Outlook), and the link read from the created event. Pure: tested.
import { parseMeetingLink, type MeetingLink } from "../meetings/link.ts";

export type CallCalendarToolkit = "googlecalendar" | "outlook";

/** Where a call's meeting comes from: created now on one of the member's calendars, or a meeting the member already has. */
export type CallMeetingSource = { kind: "create"; account: unknown } | { kind: "existing"; link: MeetingLink };

/** The meeting source a launch asks for: an existing meeting when `link` is given, null when that link is not Meet or Teams. */
export function callMeetingSource(input: { account?: unknown; link?: unknown }): CallMeetingSource | null {
  if (input.link === undefined || input.link === null || (typeof input.link === "string" && !input.link.trim())) return { kind: "create", account: input.account };
  const link = parseMeetingLink(input.link);
  return link ? { kind: "existing", link } : null;
}

export const CALL_MINUTES = 60;
/** The longest an Expert's bot stays in a salon call. */
export const CALL_MAX_MINUTES = 120;
/** How long a voice page's pass opens: the longest stay of a bot, and a margin for its arrival. */
export const VOICE_PASS_MINUTES = CALL_MAX_MINUTES + 15;
const MAX_TITLE = 200;

type Raw = Record<string, unknown>;
const isObject = (v: unknown): v is Raw => !!v && typeof v === "object" && !Array.isArray(v);
const naiveUtc = (ms: number) => new Date(ms).toISOString().slice(0, 19);

/** The Composio run that creates an event starting at `now`, with its Meet or Teams meeting, on the member's main calendar. Nobody is invited. */
export function meetingCreateRequest(toolkit: CallCalendarToolkit, now: number, title: string): { slug: string; args: Raw } {
  const subject = title.replace(/\s+/g, " ").trim().slice(0, MAX_TITLE) || "Appel";
  if (toolkit === "googlecalendar") {
    return {
      slug: "GOOGLECALENDAR_CREATE_EVENT",
      args: { calendar_id: "primary", summary: subject, start_datetime: naiveUtc(now), timezone: "UTC", event_duration_hour: CALL_MINUTES / 60, event_duration_minutes: 0, create_meeting_room: true, send_updates: "none" },
    };
  }
  return {
    slug: "OUTLOOK_CALENDAR_CREATE_EVENT",
    args: {
      user_id: "me",
      subject,
      start_datetime: naiveUtc(now),
      end_datetime: naiveUtc(now + CALL_MINUTES * 60_000),
      time_zone: "UTC",
      is_online_meeting: true,
      online_meeting_provider: "teamsForBusiness",
    },
  };
}

/** The Composio run that removes the event of a call that could not start, without notifying anyone. */
export function meetingDeleteRequest(toolkit: CallCalendarToolkit, eventId: string): { slug: string; args: Raw } {
  return toolkit === "googlecalendar"
    ? { slug: "GOOGLECALENDAR_DELETE_EVENT", args: { calendar_id: "primary", event_id: eventId, send_updates: "none" } }
    : { slug: "OUTLOOK_DELETE_CALENDAR_EVENT", args: { user_id: "me", event_id: eventId } };
}

function eventObject(data: unknown, depth = 0): Raw | null {
  let value = data;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!isObject(value) || depth > 3) return null;
  if (typeof value.id === "string" && ("hangoutLink" in value || "conferenceData" in value || "onlineMeeting" in value || "summary" in value || "subject" in value)) return value;
  for (const key of ["response_data", "event", "data"]) {
    const inner = eventObject(value[key], depth + 1);
    if (inner) return inner;
  }
  return null;
}

const firstLink = (...candidates: unknown[]): MeetingLink | null => {
  for (const c of candidates) {
    const link = parseMeetingLink(c);
    if (link) return link;
  }
  return null;
};

/** The meeting of an event Composio just created: its link and the event's id; null without a Meet or Teams link. */
export function createdMeeting(toolkit: CallCalendarToolkit, data: unknown): { link: MeetingLink; eventId: string | null } | null {
  const raw = eventObject(data);
  if (!raw) return null;
  const id = typeof raw.id === "string" && raw.id.length <= 1024 ? raw.id : null;
  if (toolkit === "googlecalendar") {
    const entryPoints = isObject(raw.conferenceData) && Array.isArray(raw.conferenceData.entryPoints) ? raw.conferenceData.entryPoints : [];
    const video = entryPoints.find((e) => isObject(e) && e.entryPointType === "video");
    const link = firstLink(raw.hangoutLink, isObject(video) ? video.uri : null);
    return link?.platform === "meet" ? { link, eventId: id } : null;
  }
  const link = firstLink(isObject(raw.onlineMeeting) ? raw.onlineMeeting.joinUrl : null, raw.onlineMeetingUrl);
  return link?.platform === "teams" ? { link, eventId: id } : null;
}
