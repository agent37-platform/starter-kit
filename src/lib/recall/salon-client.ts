import "server-only";
import { MeetingBotError } from "@/lib/meetings/bots";
import { isBotId } from "@/lib/meetings/record";
import { failed, jsonOf, leaveCall, request } from "./client";
import { parseCreatedBot, salonBotBody, type RecallSalonBotRequest } from "./wire";

// The salon Experts' bots at Recall: sending one into a meeting with its voice page, taking it out. The HTTP access
// is the Recall client's; nothing here goes through the notetaker's bots.

/** Sends a salon Expert's bot into the meeting; its id. */
export async function joinRecallSalonBot(join: RecallSalonBotRequest): Promise<string> {
  const path = "/bot/";
  const res = await request(path, { method: "POST", body: JSON.stringify(salonBotBody(join)) });
  if (!res.ok) return failed(res, path);
  const botId = parseCreatedBot(await jsonOf(res, path));
  if (!botId || !isBotId(botId)) throw new MeetingBotError("unavailable", `Recall ${path}: no bot id`);
  return botId;
}

/** Takes a bot out of its meeting; one that has ended or that Recall no longer knows is out already. */
export const removeRecallBot = (botId: string): Promise<void> => leaveCall(botId);
