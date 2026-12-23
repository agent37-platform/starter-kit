export interface BotSnapshot {
  status: string;
  joinedAt: number | null;
  endedAt: number | null;
  attributes: Record<string, string>;
}

export interface TranscriptSegment {
  speaker: string;
  text: string;
  start: number | null;
}

export type BotTranscript = { state: "ready"; segments: TranscriptSegment[] } | { state: "pending" } | { state: "none" };

export interface JoinRequest {
  link: string;
  name: string;
  imageUrl: string | null;
  message: string;
  attributes: Record<string, string>;
  joinAt?: string | null;
  /** A voice: the bot speaks, with the service the voice is for. */
  voice?: BotVoice | null;
}

/**
 * What a bot speaks with: at MeetStream, a MIA configuration and the values of its prompt; at Recall, the address of
 * the page the bot shows as its camera and plays in the meeting (the Expert's face and its Cartesia voice).
 */
export type BotVoice = { provider: "meetstream"; configId: string; params: Record<string, string> } | { provider: "recall"; page: string };

/** The services that send a bot into a meeting. A meeting keeps the one its bot was created with. */
export const BOT_PROVIDERS = ["meetstream", "recall"] as const;
export type BotProvider = (typeof BOT_PROVIDERS)[number];

export const isBotProvider = (v: unknown): v is BotProvider => (BOT_PROVIDERS as readonly unknown[]).includes(v);

/** Every provider's bots, and the provider a new bot is created with. */
export interface MeetingBotFleet {
  of(provider: BotProvider): MeetingBots;
  /** A bot that speaks joins with its voice's service; any other with the notes' service. */
  joining(voice: BotVoice | null): BotProvider;
}

export interface MeetingBots {
  join(request: JoinRequest): Promise<string>;
  snapshot(botId: string): Promise<BotSnapshot>;
  transcript(botId: string): Promise<BotTranscript>;
  participants(botId: string): Promise<string[]>;
  forget(botId: string): Promise<void>;
  reschedule(botId: string, joinAt: string, link: string): Promise<void>;
  cancelScheduled(botId: string): Promise<void>;
}

export type MeetingBotFailure = "busy" | "refused" | "unavailable";

export class MeetingBotError extends Error {
  readonly kind: MeetingBotFailure;
  constructor(kind: MeetingBotFailure, message: string) {
    super(message);
    this.name = "MeetingBotError";
    this.kind = kind;
  }
}

export const BOT_ATTRIBUTES = { agent: "agent", profile: "profile", meeting: "meeting", user: "user" } as const;
