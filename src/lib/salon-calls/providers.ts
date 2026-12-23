import "server-only";
import { cartesiaVoiceFor } from "@/lib/cartesia/client";
import { MeetingBotError, type BotProvider, type BotSnapshot, type BotVoice } from "@/lib/meetings/bots";
import { meetstreamBots } from "@/lib/meetstream/client";
import { agentParams, wakeWords, type MiaExpert, type MiaParams } from "@/lib/meetstream/mia";
import { joinSalonBot, miaConfigFor, removeBot } from "@/lib/meetstream/mia-client";
import { recallBots } from "@/lib/recall/client";
import { joinRecallSalonBot, removeRecallBot } from "@/lib/recall/salon-client";
import { resolverToken } from "@/lib/runtime-config";
import { VOICE_PASS_MINUTES } from "./meeting";
import { voicePageUrl } from "./voice-page";
import { sealVoicePass, voicePassKey } from "./voice-pass";

// The Experts' bots of a salon call, at the service the call was launched with: MeetStream (a MIA agent speaks
// through the bot, which shows the Expert's face) or Recall (the bot shows the Expert's voice page: its picture,
// and the Yelema Expert on its instance answering in a Cartesia voice). Launching, following, taking out and ending
// a call go through here only.

/** Where a salon Expert answers: its instance, its profile there, and the member the instance's turns are made for. */
export interface ExpertHost {
  instance: string;
  profile: string;
  user: string;
}

/** An Expert who speaks in a call. */
export interface SalonSpeaker {
  expert: MiaExpert;
  params: MiaParams;
  /** The Expert on its instance; null when its instance is not known to this app. */
  host: ExpertHost | null;
  imageUrl: string | null;
  /** The catalogue's larger portrait, which the voice page fills its frame with (else `imageUrl`). */
  portraitUrl: string | null;
  /** The call, its launch (ms), and the origin the voice page is served from (the launcher's site). */
  call: string;
  at: number;
  origin: string;
}

/** What sending an Expert's bot adds to its voice. */
export interface SalonBotJoin {
  link: string;
  message: string;
  attributes: Record<string, string>;
  /** The longest the bot stays in the meeting, in seconds. */
  maxSeconds: number;
}

export interface SalonBots {
  /** The voice an Expert speaks with: also that of the launcher's notetaker when it is one of the salon's Experts. */
  voice(speaker: SalonSpeaker): Promise<BotVoice>;
  /** Sends an Expert's bot into the meeting; its id. */
  join(speaker: SalonSpeaker, bot: SalonBotJoin): Promise<string>;
  snapshot(botId: string): Promise<BotSnapshot>;
  remove(botId: string): Promise<void>;
}

const MAX_PHOTO = 2048;

/** The bot's browser, at Recall, reaches only a public https site. */
function publicHttps(origin: string): boolean {
  try {
    const { protocol, hostname } = new URL(origin);
    return protocol === "https:" && hostname !== "localhost" && !hostname.endsWith(".localhost") && !/^(127\.|0\.0\.0\.0$|\[)/.test(hostname);
  } catch {
    return false;
  }
}

const meetstreamSalon: SalonBots = {
  async voice({ expert, params }) {
    return { provider: "meetstream", configId: await miaConfigFor(expert), params: agentParams(params) };
  },
  async join({ expert, params, imageUrl }, bot) {
    const configId = await miaConfigFor(expert);
    return joinSalonBot({ ...bot, name: params.expert_name, imageUrl, configId, params });
  },
  snapshot: (botId) => meetstreamBots.snapshot(botId),
  remove: removeBot,
};

/**
 * The Expert's voice page: its address carries the sealed pass (the Expert on its instance, its voice and name, the
 * call's context, its picture), valid as long as the call is followed.
 */
async function voicePage({ expert, params, host, imageUrl, portraitUrl, call, at, origin }: SalonSpeaker): Promise<string> {
  if (!publicHttps(origin)) throw new MeetingBotError("unavailable", `voice page: ${origin} is not a public https origin`);
  if (!host) throw new MeetingBotError("refused", `voice page: no instance known for ${expert.key}`);
  const words = wakeWords(params.expert_name);
  if (!words.length) throw new MeetingBotError("refused", `voice page: no name to call ${expert.key} by`);
  const key = voicePassKey(resolverToken());
  if (!key) throw new MeetingBotError("unavailable", "APP_RESOLVER_TOKEN is not set: no voice pass");
  const voice = await cartesiaVoiceFor(expert.pronoun);
  const photo = [portraitUrl, imageUrl].find((url): url is string => !!url && url.length <= MAX_PHOTO) ?? null;
  const pass = sealVoicePass(key, { ...host, voice, words, vars: agentParams(params), name: params.expert_name, photo, call, exp: at + VOICE_PASS_MINUTES * 60_000 });
  return voicePageUrl(origin, pass);
}

const recallSalon: SalonBots = {
  async voice(speaker) {
    return { provider: "recall", page: await voicePage(speaker) };
  },
  async join(speaker, bot) {
    return joinRecallSalonBot({ ...bot, name: speaker.params.expert_name, page: await voicePage(speaker) });
  },
  snapshot: (botId) => recallBots.snapshot(botId),
  remove: removeRecallBot,
};

export const salonBots = (provider: BotProvider): SalonBots => (provider === "recall" ? recallSalon : meetstreamSalon);
