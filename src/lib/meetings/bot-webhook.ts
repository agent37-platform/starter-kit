import "server-only";
import { isProfileId } from "@/lib/profile-id";
import type { BotProvider } from "./bots";
import { BOT_ATTRIBUTES } from "./bots";
import { memberIdentityOf, readAgenda } from "./calendars";
import type { Defer } from "./defer";
import type { MeetingScope } from "./drive";
import { ACTIVE_PHASES, isMeetingId } from "./record";
import { meetings } from "./service";

// A bot's event, from its service's webhook: the meeting it names (its attributes), moved on, and the member's
// agenda synced once the meeting is over.

const PLAIN_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;

export interface BotEventTarget {
  scope: MeetingScope;
  meetingId: string;
}

/** The meeting a bot's attributes name; null when they name none or are malformed. */
export function targetOf(attributes: Record<string, string>): BotEventTarget | null {
  const agentId = attributes[BOT_ATTRIBUTES.agent];
  const profile = attributes[BOT_ATTRIBUTES.profile];
  const meetingId = attributes[BOT_ATTRIBUTES.meeting];
  const userId = attributes[BOT_ATTRIBUTES.user];
  if (!agentId || !PLAIN_ID.test(agentId) || !profile || !isProfileId(profile) || !isMeetingId(meetingId)) return null;
  if (userId !== undefined && !PLAIN_ID.test(userId)) return null;
  return { scope: { agentId, profile, userId: userId ?? null, workspace: null }, meetingId };
}

/** Moves the meeting on for `provider`'s bot `botId`, then syncs the member's agenda once it is over; failures are logged. */
export async function onBotEvent(provider: BotProvider, target: BotEventTarget, event: string, botId: string): Promise<void> {
  const tasks: Promise<void>[] = [];
  const defer: Defer = (task) => {
    tasks.push(task().catch((e) => console.error(`[${provider}] deferred task:`, e instanceof Error ? e.message : e)));
  };
  try {
    const record = await meetings.onBotEvent(target.scope, target.meetingId, provider, botId, defer);
    const userId = target.scope.userId;
    if (record && userId && !ACTIVE_PHASES.has(record.phase)) {
      const member = memberIdentityOf(userId);
      await meetings
        .syncAfterMeeting(target.scope, { host: null, calendars: async () => [], read: (calendar, now) => readAgenda(member, calendar, now) })
        .catch((e) => console.error(`[${provider}] agenda sync:`, e instanceof Error ? e.message : e));
    }
  } catch (e) {
    console.error(`[${provider}] ${event} for ${botId}:`, e instanceof Error ? e.message : e);
  }
  await Promise.all(tasks);
}
