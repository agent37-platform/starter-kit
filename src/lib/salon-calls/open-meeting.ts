import "server-only";
import { composioUserId, runMemberTool } from "@/lib/composio";
import type { MeetingLink } from "@/lib/meetings/link";
import type { AgentRow } from "@/lib/types";
import { meetLookup, meetOpen, meetSpaceName, pickOpener, teamsLookup, teamsMeeting, teamsOpen, type OpenerAccount } from "./opening";
import type { CallCalendar } from "./view";

// Opens a salon call's meeting to the Experts' bots before they join, on the member's Google Meet or Microsoft
// Teams account. Best effort: a meeting not opened is still used, and its bots wait to be admitted.

const SPACE_RETRY_MS = 2_000;

async function run(member: string, account: string, request: { slug: string; args: Record<string, unknown> }): Promise<unknown> {
  const result = await runMemberTool(member, account, request.slug, request.args);
  if (!result.ok) throw new Error(`${request.slug}: ${result.error?.slice(0, 300) ?? "refused"}`);
  return result.data;
}

async function openMeet(member: string, account: string, link: MeetingLink): Promise<boolean> {
  const lookup = meetLookup(link);
  if (!lookup) return false;
  let space = meetSpaceName(await run(member, account, lookup));
  if (!space) {
    await new Promise((r) => setTimeout(r, SPACE_RETRY_MS));
    space = meetSpaceName(await run(member, account, lookup));
  }
  if (!space) throw new Error("GOOGLEMEET_GET_MEET: no space name");
  await run(member, account, meetOpen(space));
  return true;
}

async function openTeams(member: string, account: string, link: MeetingLink): Promise<boolean> {
  const lookup = teamsLookup(link);
  if (!lookup) return false;
  const meeting = teamsMeeting(await run(member, account, lookup), link);
  if (!meeting) throw new Error("MICROSOFT_TEAMS_LIST_ONLINE_MEETINGS: meeting or organizer not found");
  await run(member, account, teamsOpen(meeting));
  return true;
}

/** True once the meeting lets guests in without admission; false without an account for it, or on failure (logged). */
export async function openMeeting(row: AgentRow, calendar: CallCalendar, openers: readonly OpenerAccount[], link: MeetingLink): Promise<boolean> {
  const opener = pickOpener(openers, calendar);
  if (!opener) return false;
  const member = composioUserId(row);
  try {
    return opener.toolkit === "googlemeet" ? await openMeet(member, opener.account, link) : await openTeams(member, opener.account, link);
  } catch (e) {
    console.error("[salon-call] open meeting:", e instanceof Error ? e.message : e);
    return false;
  }
}
