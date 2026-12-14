import "server-only";
import { MeetingBotError } from "@/lib/meetings/bots";
import { isBotId } from "@/lib/meetings/record";
import { memo } from "@/lib/memo";
import { bodyOf, failed, request, TIMEOUT_MS } from "./client";
import { miaConfigBody, miaEngine, parseCreatedMia, parseMiaConfigs, parseMiaManaged, salonBotBody, type MiaExpert, type SalonBotRequest } from "./mia";
import { parseCreatedBot } from "./wire";

// The salon Experts' bots at MeetStream: their MIA configuration, sending one into a meeting, taking it out.
// The HTTP access is the MeetStream client's; nothing here goes through the notetaker's bots.

const miaConfigs = memo<string>({ ttlMs: 6 * 60 * 60_000, maxEntries: 500, maxFlightMs: TIMEOUT_MS * 2 + 5_000 });

/**
 * The MIA configuration of an Expert, on the models the account's inbuilt keys offer (read from the same listing):
 * found by its name, created once otherwise; its id.
 */
export function miaConfigFor(expert: MiaExpert): Promise<string> {
  return miaConfigs.get(JSON.stringify([expert.key, expert.name, expert.pronoun]), async () => {
    const listPath = "/mia";
    const listed = await request(listPath);
    if (!listed.ok) return failed(listed, listPath);
    const answer = await bodyOf(listed, listPath);
    const engine = miaEngine(parseMiaManaged(answer));
    if (!engine) throw new MeetingBotError("unavailable", "MeetStream /mia: inbuilt keys off, or no model offered for a section");
    const body = miaConfigBody(expert, engine);
    if (!body) throw new MeetingBotError("refused", "MIA: no wake word for this expert");
    const name = String(body.agent_name);
    const found = parseMiaConfigs(answer).find((c) => c.name === name);
    if (found) return found.id;
    const created = await request(listPath, { method: "POST", body: JSON.stringify(body) });
    if (!created.ok) return failed(created, listPath);
    const id = parseCreatedMia(await bodyOf(created, listPath));
    if (!id) throw new MeetingBotError("unavailable", "MeetStream /mia: no agent_config_id");
    return id;
  });
}

/** Sends a salon Expert's bot into the meeting; its id. */
export async function joinSalonBot(join: SalonBotRequest): Promise<string> {
  const path = "/bots/create_bot";
  const res = await request(path, { method: "POST", body: JSON.stringify(salonBotBody(join)) });
  if (!res.ok) return failed(res, path);
  const botId = parseCreatedBot(await bodyOf(res, path));
  if (!botId || !isBotId(botId)) throw new MeetingBotError("unavailable", `MeetStream ${path}: no bot id`);
  return botId;
}

/** Takes a bot out of its meeting; a bot MeetStream no longer knows is out already. */
export async function removeBot(botId: string): Promise<void> {
  if (!isBotId(botId)) throw new MeetingBotError("refused", "Invalid bot id");
  const path = `/bots/${botId}/remove_bot`;
  const res = await request(path, { method: "POST" });
  if (res.status === 404) return void (await res.body?.cancel().catch(() => undefined));
  if (!res.ok) return failed(res, path);
  await res.body?.cancel().catch(() => undefined);
}
