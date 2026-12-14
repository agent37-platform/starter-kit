// Opening a salon call's meeting so the Experts' bots, which join as guests, come in without being admitted: Meet
// in "open" access (Google Meet toolkit), Teams with no lobby for anyone (Microsoft Teams toolkit), each run on the
// member's own connected account. The Composio runs and the reading of their answers. Pure: tested.
import type { MeetingLink } from "../meetings/link.ts";
import type { CallCalendarToolkit } from "./meeting.ts";

export type OpenerToolkit = "googlemeet" | "microsoft_teams";

/** The toolkit that opens the meetings each calendar creates. */
export const OPENER_OF: Record<CallCalendarToolkit, OpenerToolkit> = { googlecalendar: "googlemeet", outlook: "microsoft_teams" };
export const OPENER_LABEL: Record<OpenerToolkit, string> = { googlemeet: "Google Meet", microsoft_teams: "Microsoft Teams" };

export const isOpenerToolkit = (v: unknown): v is OpenerToolkit => v === "googlemeet" || v === "microsoft_teams";

export interface OpenerAccount {
  toolkit: OpenerToolkit;
  account: string;
  email: string | null;
}

const sameEmail = (a: string | null, b: string | null): boolean => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

/** The account that opens a meeting of this calendar: the one with the calendar's address, else the only one. */
export function pickOpener(accounts: readonly OpenerAccount[], calendar: { toolkit: CallCalendarToolkit; email: string | null }): OpenerAccount | null {
  const mine = accounts.filter((a) => a.toolkit === OPENER_OF[calendar.toolkit]);
  return mine.find((a) => sameEmail(a.email, calendar.email)) ?? (mine.length === 1 ? mine[0] : null);
}

type Raw = Record<string, unknown>;
type Run = { slug: string; args: Raw };
const isObject = (v: unknown): v is Raw => !!v && typeof v === "object" && !Array.isArray(v);

/** The objects of a Composio answer, outermost first: JSON strings parsed, `data` / `response_data` walked into. */
function layers(data: unknown, depth = 0): Raw[] {
  let value = data;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (!isObject(value) || depth > 3) return [];
  return [value, ...layers(value.response_data, depth + 1), ...layers(value.data, depth + 1)];
}

const MEET_CODE = /^https:\/\/meet\.google\.com\/([a-z]{3}-[a-z]{4}-[a-z]{3})$/;
const SPACE_NAME = /^spaces\/[A-Za-z0-9_-]{1,128}$/;

/** Google: the space of the meeting, read by its code (`spaces/{meetingCode}`). */
export function meetLookup(link: MeetingLink): Run | null {
  const code = link.platform === "meet" ? MEET_CODE.exec(link.url)?.[1] : null;
  return code ? { slug: "GOOGLEMEET_GET_MEET", args: { space_name: code } } : null;
}

/** The space's resource name (`spaces/<id>`), the only name Google takes to change it. */
export function meetSpaceName(data: unknown): string | null {
  for (const raw of layers(data)) if (typeof raw.name === "string" && SPACE_NAME.test(raw.name)) return raw.name;
  return null;
}

/** Google: anyone with the link joins without knocking. */
export const meetOpen = (space: string): Run => ({ slug: "GOOGLEMEET_UPDATE_SPACE", args: { name: space, config: { accessType: "OPEN" }, updateMask: "config.accessType" } });

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MEETING_ID = /^[A-Za-z0-9_\-=+/.:%]{1,512}$/;

/** Teams: the meeting found by its join link (personal Teams, `teams.live.com`, has no such meeting). */
export function teamsLookup(link: MeetingLink): Run | null {
  if (link.platform !== "teams" || !link.url.startsWith("https://teams.microsoft.com/")) return null;
  return { slug: "MICROSOFT_TEAMS_LIST_ONLINE_MEETINGS", args: { user_id: "me", filter: `JoinWebUrl eq '${link.url.replace(/'/g, "''")}'` } };
}

const decoded = (url: string): string => {
  try {
    return decodeURIComponent(url).toLowerCase();
  } catch {
    return url.toLowerCase();
  }
};

/** The meeting whose join link is `link`, and the id of its organizer (who owns it). */
export function teamsMeeting(data: unknown, link: MeetingLink): { id: string; owner: string } | null {
  for (const raw of layers(data)) {
    const items = Array.isArray(raw.value) ? raw.value : [];
    for (const m of items.slice(0, 20)) {
      if (!isObject(m) || typeof m.id !== "string" || !MEETING_ID.test(m.id)) continue;
      if (typeof m.joinWebUrl !== "string" || decoded(m.joinWebUrl) !== decoded(link.url)) continue;
      const organizer = isObject(m.participants) && isObject(m.participants.organizer) ? m.participants.organizer : null;
      const user = organizer && isObject(organizer.identity) && isObject(organizer.identity.user) ? organizer.identity.user : null;
      const owner = user && typeof user.id === "string" && GUID.test(user.id) ? user.id : null;
      if (owner) return { id: m.id, owner };
    }
  }
  return null;
}

/** Teams: nobody waits in the lobby. */
export const teamsOpen = (meeting: { id: string; owner: string }): Run => ({
  slug: "MICROSOFT_TEAMS_UPDATE_ONLINE_MEETING",
  args: { user_id: meeting.owner, online_meeting_id: meeting.id, lobby_bypass_settings: { scope: "everyone", isDialInBypassEnabled: false } },
});
