import "server-only";
import { meetstreamBots } from "@/lib/meetstream/client";
import { createAgendaSync } from "./agenda-sync";
import type { MeetingBots } from "./bots";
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

export function createMeetings(bots: MeetingBots) {
  const lifecycle = createLifecycle(bots);
  const listing = createListing(lifecycle.advance);
  const agendaSync = createAgendaSync(bots);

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

export const meetings = createMeetings(meetstreamBots);
