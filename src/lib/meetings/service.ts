import "server-only";
import { meetstreamBots } from "@/lib/meetstream/client";
import { recallBots } from "@/lib/recall/client";
import { meetingNotesProvider } from "@/lib/runtime-config";
import { createAgendaSync } from "./agenda-sync";
import type { MeetingBotFleet } from "./bots";
import type { Defer } from "./defer";
import type { MeetingScope } from "./drive";
import type { MeetingRequester } from "./expert-turns";
import { createLifecycle, type StartOptions } from "./meeting-lifecycle";
import { createListing } from "./meeting-list";
import { sendMinutes, sendOptions } from "./minutes-delivery";
import { minutesPage } from "./minutes-page";

export type { AgendaPorts } from "./agenda-sync";
export type { Defer } from "./defer";
export type { MeetingRequester } from "./expert-turns";
export type { BotVoice } from "./bots";
export type { StartOptions } from "./meeting-lifecycle";
export type { MeetingOrigin } from "./record";
export { parsePageRequest, type PageRequest } from "./meeting-list";
export type { SendPorts } from "./minutes-delivery";
export { MINUTES_PAGE_CSP } from "./minutes-page";

export function createMeetings(fleet: MeetingBotFleet) {
  const lifecycle = createLifecycle(fleet);
  const listing = createListing(lifecycle.advance);
  const agendaSync = createAgendaSync(fleet);

  const start = (scope: MeetingScope, rawLink: unknown, requester: MeetingRequester, defer: Defer, options: StartOptions = {}) =>
    lifecycle.start(scope, rawLink, requester, async () => (await listing.list(scope, defer)).items, options);

  return {
    list: listing.list,
    start,
    send: sendMinutes,
    sendOptions,
    page: minutesPage,
    rewrite: lifecycle.rewrite,
    onBotEvent: lifecycle.onBotEvent,
    ...agendaSync,
  };
}

/** MeetStream and Recall.ai; a new bot goes to its voice's service when it speaks, else to `MEETING_BOTS_NOTES`. */
const fleet: MeetingBotFleet = {
  of: (provider) => (provider === "recall" ? recallBots : meetstreamBots),
  joining: (voice) => voice?.provider ?? meetingNotesProvider(),
};

export const meetings = createMeetings(fleet);
