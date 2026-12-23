import "server-only";
import { waitUntil } from "@vercel/functions";
import { ApiError } from "@/lib/http";
import { MeetingBotError, type BotSnapshot } from "@/lib/meetings/bots";
import { memo } from "@/lib/memo";
import { deployVersion } from "@/lib/runtime-config";
import { sharedCacheOn, sharedLayer, throughShared, vercelRuntimeCache } from "@/lib/shared-cache";
import { openedTicket } from "./access";
import { callBotState, ownsSalonBot, type CallBotState } from "./bots";
import { waitMs } from "./limits";
import { notesOnce, notesState } from "./notes";
import { salonBots } from "./providers";
import type { CallTicket } from "./ticket";
import { botsStillIn, callOver, pastCeiling, type CallView } from "./view";
import { revokeVoice } from "./voice-revocation";

// A launched call: where its Experts stand, the launcher's notetaker sent once one is in, taking one out, ending it,
// and its Experts taken out past its ceiling.

const SNAPSHOT_S = 10;
const snapshots = memo<BotSnapshot>({ ttlMs: SNAPSHOT_S * 1000, maxEntries: 2000 });
const sharedSnapshots = sharedCacheOn(process.env) ? sharedLayer<BotSnapshot>("salon-call-bot", SNAPSHOT_S, () => vercelRuntimeCache(deployVersion())) : null;

/** A bot's detail at the call's service, read once per `SNAPSHOT_S` for every member following the call. */
function snapshotOf(ticket: CallTicket, botId: string): Promise<BotSnapshot> {
  const key = `${ticket.provider}:${botId}`;
  const load = () => salonBots(ticket.provider).snapshot(botId);
  return snapshots.get(key, sharedSnapshots ? () => throughShared(sharedSnapshots, `bot:${key}`, load, () => false, (p) => waitUntil(p)) : load);
}

async function forgetSnapshot(ticket: CallTicket, botId: string): Promise<void> {
  const key = `${ticket.provider}:${botId}`;
  snapshots.drop(key);
  await sharedSnapshots?.drop(`bot:${key}`);
}

async function botStates(ticket: CallTicket): Promise<Map<string, CallBotState>> {
  const states = new Map<string, CallBotState>();
  await Promise.all(
    ticket.bots.map(async (b) => {
      try {
        const snapshot = await snapshotOf(ticket, b.id);
        states.set(b.id, ownsSalonBot(snapshot, ticket) ? callBotState(snapshot) : "gone");
      } catch (e) {
        if (e instanceof MeetingBotError && e.kind === "refused") states.set(b.id, "gone");
        else console.error(`[salon-call] state of ${b.id}:`, e instanceof Error ? e.message : e);
      }
    }),
  );
  return states;
}

async function viewOf(ticket: CallTicket, states: Map<string, CallBotState>): Promise<CallView> {
  const bots = ticket.bots.map((b) => ({ ...b, state: states.get(b.id) ?? ("arriving" as const) }));
  return { link: ticket.link, at: ticket.at, bots, failed: ticket.failed, over: callOver(bots, ticket.at, Date.now()), notes: await notesState(ticket) };
}

const expertIn = (states: Map<string, CallBotState>): boolean => [...states.values()].includes("present");

/** The launcher's notetaker, when it is not a salon Expert, goes in once an Expert of the salon is in the meeting; never if none comes in. */
function notesWhenExpertIn(ticket: CallTicket, states: Map<string, CallBotState>): void {
  if (ticket.notes && !ticket.notes.speaks && expertIn(states)) waitUntil(notesOnce(ticket).catch((e) => console.error("[salon-call] notes:", e instanceof Error ? e.message : e)));
}

const WATCH_EVERY_MS = 5_000;

/** Right after the launch: sends the notetaker as soon as an Expert is in, until `untilMs`; the members' follow takes over after. */
export async function watchForNotes(ticket: CallTicket, untilMs: number): Promise<void> {
  if (!ticket.notes || ticket.notes.speaks) return;
  while (Date.now() + WATCH_EVERY_MS < untilMs) {
    await waitMs(WATCH_EVERY_MS);
    const states = await botStates(ticket);
    if (expertIn(states)) return void (await notesOnce(ticket));
    if (ticket.bots.every((b) => states.get(b.id) === "gone")) return;
  }
}

/**
 * Where the call's bots stand, for any member of the salon. The notetaker is sent once an Expert is in; past the
 * ceiling, the bots still in are taken out.
 */
export async function callView(salon: string, raw: unknown): Promise<CallView> {
  const ticket = await openedTicket(salon, raw, false);
  const states = await botStates(ticket);
  notesWhenExpertIn(ticket, states);
  const still = botsStillIn(ticket.bots, states);
  if (still.length && pastCeiling(ticket.at, Date.now())) waitUntil(takeOutPastCeiling(ticket, still.map((b) => b.id)));
  return viewOf(ticket, states);
}

const ceilingRuns = memo<true>({ ttlMs: 60_000, maxEntries: 2000 });

/** Once a minute per call at most, whoever follows it. */
function takeOutPastCeiling(ticket: CallTicket, botIds: string[]): Promise<unknown> {
  return ceilingRuns
    .get(ticket.call, async () => {
      const out = await Promise.allSettled(botIds.map((id) => removeOwned(ticket, id)));
      out.forEach((r, i) => r.status === "rejected" && console.error(`[salon-call] ceiling ${botIds[i]}:`, r.reason instanceof Error ? r.reason.message : r.reason));
      return true;
    })
    .catch(() => undefined);
}

/** Takes one Expert's bot out of the meeting; its voice page, if it has one, is taken back first. */
async function removeOwned(ticket: CallTicket, botId: string): Promise<void> {
  const snapshot = await snapshotOf(ticket, botId);
  if (!ownsSalonBot(snapshot, ticket)) throw new ApiError(404, "not_found", "Cet Expert n’est plus dans l’appel.");
  const profile = ticket.bots.find((b) => b.id === botId)?.profile;
  if (profile) await revokeVoice(ticket.call, profile);
  try {
    await salonBots(ticket.provider).remove(botId);
  } finally {
    await forgetSnapshot(ticket, botId);
  }
}

/** Takes one Expert out of the meeting; any member of the salon may. */
export async function removeCallExpert(salon: string, raw: unknown, botId: unknown): Promise<CallView> {
  const ticket = await openedTicket(salon, raw, true);
  const bot = ticket.bots.find((b) => b.id === botId);
  if (!bot) throw new ApiError(404, "not_found", "Cet Expert n’est pas dans l’appel.");
  try {
    await removeOwned(ticket, bot.id);
  } catch (e) {
    if (e instanceof ApiError) throw e;
    console.error(`[salon-call] remove ${bot.id}:`, e instanceof Error ? e.message : e);
    throw new ApiError(502, "remove_failed", `${bot.name} n’a pas pu sortir de la réunion. Réessayez, ou retirez-le depuis la réunion.`);
  }
  return viewOf(ticket, await botStates(ticket));
}

/** Takes every Expert still in the meeting out of it. The meeting stays the host's; the notetaker stays for its minutes. */
export async function endCall(salon: string, raw: unknown): Promise<CallView> {
  const ticket = await openedTicket(salon, raw, true);
  const states = await botStates(ticket);
  const still = botsStillIn(ticket.bots, states);
  const results = await Promise.allSettled(still.map((b) => removeOwned(ticket, b.id)));
  const failed = results.filter((r) => r.status === "rejected" && !(r.reason instanceof ApiError));
  for (const r of failed) console.error("[salon-call] end:", r.status === "rejected" && r.reason instanceof Error ? r.reason.message : r);
  if (failed.length) throw new ApiError(502, "end_failed", "Certains Experts n’ont pas pu sortir de la réunion. Réessayez.");
  return viewOf(ticket, await botStates(ticket));
}
