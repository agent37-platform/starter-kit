// A salon call's bots, at MeetStream or Recall: the attributes they carry, the check before following or removing one, and
// where each stands. Pure: tested.
import type { BotSnapshot } from "../meetings/bots.ts";
import { phaseOf } from "../meetings/phase.ts";

export const SALON_BOT_KIND = "salon";
export const SALON_BOT_ATTRIBUTES = { kind: "kind", workspace: "workspace", salon: "salon", call: "call", by: "by", expert: "expert" } as const;

/** The call a salon bot belongs to: its client (workspace), salon and call. */
export interface SalonBotOwner {
  workspace: string;
  salon: string;
  call: string;
}

export function salonBotAttributes(owner: SalonBotOwner & { by: string; expert: string }): Record<string, string> {
  const a = SALON_BOT_ATTRIBUTES;
  return { [a.kind]: SALON_BOT_KIND, [a.workspace]: owner.workspace, [a.salon]: owner.salon, [a.call]: owner.call, [a.by]: owner.by, [a.expert]: owner.expert };
}

/** A bot is followed or removed only if its service says it belongs to this call of this salon of this client. */
export const ownsSalonBot = (bot: BotSnapshot, owner: SalonBotOwner): boolean =>
  bot.attributes[SALON_BOT_ATTRIBUTES.kind] === SALON_BOT_KIND &&
  bot.attributes[SALON_BOT_ATTRIBUTES.workspace] === owner.workspace &&
  bot.attributes[SALON_BOT_ATTRIBUTES.salon] === owner.salon &&
  bot.attributes[SALON_BOT_ATTRIBUTES.call] === owner.call;

export type CallBotState = "arriving" | "waiting" | "present" | "gone";

export function callBotState(bot: BotSnapshot): CallBotState {
  const phase = phaseOf(bot);
  if (phase === "waiting") return "waiting";
  if (phase === "in_meeting") return "present";
  if (phase === null || phase === "scheduled" || phase === "joining") return "arriving";
  return "gone";
}
