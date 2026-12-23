// Recall.ai's bot API: the region's address, the bodies that send a note-taking bot and a salon Expert's bot, and the reading of a bot,
// its transcript and its participants. Pure: tested.
import type { BotSnapshot, JoinRequest, TranscriptSegment } from "../meetings/bots.ts";

export const RECALL_REGIONS = ["eu-central-1", "us-east-1", "us-west-2", "ap-northeast-1"] as const;

export const RETENTION_HOURS = 24;
export const EVERYONE_LEFT_TIMEOUT_S = 60;
export const WAITING_ROOM_TIMEOUT_S = 600;

const MAX_BOT_NAME = 100;
const MAX_MESSAGE = 4000;
const MAX_ATTRIBUTE = 200;
const MAX_SEGMENTS = 20_000;
const MAX_PARTICIPANTS = 200;

type Raw = Record<string, unknown>;

const isObject = (v: unknown): v is Raw => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const seconds = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
const instant = (v: unknown): number | null => {
  const at = typeof v === "string" ? Date.parse(v) : NaN;
  return Number.isNaN(at) ? null : at;
};

/** The API's base for a region; null for a region Recall does not have. */
export function recallBase(region: string | undefined): string | null {
  return region && (RECALL_REGIONS as readonly string[]).includes(region) ? `https://${region}.recall.ai/api/v1` : null;
}

export const botName = (name: string): string =>
  name
    .replace(/[^\p{L}\p{N} '._@-]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_BOT_NAME);

/** A bot that shows a page (`page`) as its camera, and plays its sound in the meeting, on the machine Recall advises for it. */
export const WEB_VARIANT = { zoom: "web_4_core", google_meet: "web_4_core", microsoft_teams: "web_4_core", webex: "web_4_core" } as const;

const pageOutput = (page: string) => ({ output_media: { camera: { kind: "webpage", config: { url: page } } }, variant: WEB_VARIANT });

const metadataOf = (attributes: Record<string, string>) => Object.fromEntries(Object.entries(attributes).map(([k, v]) => [k, v.slice(0, MAX_ATTRIBUTE)]));

const chatOf = (message: string) => {
  const text = message.slice(0, MAX_MESSAGE);
  return text ? { chat: { on_bot_join: { send_to: "everyone", message: text } } } : {};
};

/**
 * `POST /bot/`: the bot's name, the consent message in the chat as it joins, the Expert's face as its camera
 * (`camera`, a base64 JPEG) or, for a bot that speaks, its voice page (`voice.page`: face and voice), the meeting's
 * attributes as `metadata`, Recall's transcript in the language spoken, and the recording kept `RETENTION_HOURS`.
 */
export function createBotBody(request: JoinRequest, camera: string | null): Record<string, unknown> {
  const page = request.voice?.provider === "recall" ? request.voice.page : null;
  const frame = !page && camera ? { kind: "jpeg", b64_data: camera } : null;
  return {
    meeting_url: request.link,
    bot_name: botName(request.name),
    ...(request.joinAt ? { join_at: request.joinAt } : {}),
    metadata: metadataOf(request.attributes),
    ...chatOf(request.message),
    ...(page ? pageOutput(page) : {}),
    ...(frame ? { automatic_video_output: { in_call_recording: frame, in_call_not_recording: frame } } : {}),
    automatic_leave: { waiting_room_timeout: WAITING_ROOM_TIMEOUT_S, everyone_left_timeout: { timeout: EVERYONE_LEFT_TIMEOUT_S } },
    recording_config: {
      transcript: { provider: { recallai_streaming: { mode: "prioritize_accuracy", language_code: "auto" } } },
      retention: { type: "timed", hours: RETENTION_HOURS },
    },
  };
}

/** A salon Expert's bot at Recall: it shows its voice page (`page`) and records no transcript. */
export interface RecallSalonBotRequest {
  link: string;
  name: string;
  message: string;
  attributes: Record<string, string>;
  page: string;
  /** The longest the bot stays in the meeting, in seconds. */
  maxSeconds: number;
}

export const SALON_NO_ONE_JOINED_S = 600;
const SALON_STAY_MIN_S = 600;

/** `POST /bot/` for a salon Expert: the voice page as camera and sound, the call's attributes as `metadata`, out after `maxSeconds`. */
export function salonBotBody(request: RecallSalonBotRequest): Record<string, unknown> {
  const stay = Number.isFinite(request.maxSeconds) ? Math.max(SALON_STAY_MIN_S, Math.round(request.maxSeconds)) : SALON_STAY_MIN_S;
  return {
    meeting_url: request.link,
    bot_name: botName(request.name),
    metadata: metadataOf(request.attributes),
    ...chatOf(request.message),
    ...pageOutput(request.page),
    automatic_leave: {
      waiting_room_timeout: WAITING_ROOM_TIMEOUT_S,
      noone_joined_timeout: SALON_NO_ONE_JOINED_S,
      everyone_left_timeout: { timeout: EVERYONE_LEFT_TIMEOUT_S },
      in_call_not_recording_timeout: stay,
      in_call_recording_timeout: stay,
    },
    recording_config: { retention: { type: "timed", hours: RETENTION_HOURS } },
  };
}

export function parseCreatedBot(body: unknown): string | null {
  return isObject(body) ? text(body.id) : null;
}

// Recall's status codes, in the words `phaseOf` reads (meetings/phase.ts).
const STATUS: Record<string, string> = {
  joining_call: "joining",
  in_waiting_room: "inwaitingroom",
  in_call_not_recording: "inmeeting",
  recording_permission_allowed: "inmeeting",
  in_call_recording: "recording",
  recording_permission_denied: "recordingpermissiondenied",
  call_ended: "stopped",
  done: "done",
  fatal: "failed",
};
const IN_CALL = new Set(["in_call_not_recording", "recording_permission_allowed", "in_call_recording"]);
const OVER = new Set(["call_ended", "done", "fatal"]);

interface StatusChange {
  code: string;
  at: number | null;
}

function statusChanges(v: unknown): StatusChange[] {
  if (!Array.isArray(v)) return [];
  return v.filter(isObject).flatMap((s) => {
    const code = text(s.code);
    return code ? [{ code, at: instant(s.created_at) }] : [];
  });
}

function stringMap(v: unknown): Record<string, string> {
  if (!isObject(v)) return {};
  return Object.fromEntries(Object.entries(v).filter((e): e is [string, string] => typeof e[1] === "string"));
}

/** `GET /bot/{id}/`: where the bot stands (its last status that is not a breakout room's), when it came in and left, its metadata. */
export function parseBotDetail(body: unknown, now: number): BotSnapshot | null {
  if (!isObject(body) || !text(body.id)) return null;
  const changes = statusChanges(body.status_changes).filter((s) => s.code in STATUS);
  const last = changes.at(-1);
  const joinAt = instant(body.join_at);
  const status = last ? STATUS[last.code] : joinAt !== null && joinAt > now ? "scheduled" : "joining";
  return {
    status,
    joinedAt: changes.find((s) => IN_CALL.has(s.code))?.at ?? null,
    endedAt: changes.find((s) => OVER.has(s.code))?.at ?? null,
    attributes: stringMap(body.metadata),
  };
}

/** What a bot's recordings say of one artifact: every one ready (its download addresses), one still under way, or one failed. */
export type ArtifactState = { state: "ready"; urls: string[] } | { state: "pending" } | { state: "failed" };

const httpsAddress = (v: unknown): string | null => {
  const url = text(v);
  return url && /^https:\/\//i.test(url) ? url : null;
};

/**
 * The bot's `artifact` (`transcript`, `participant_events`) across its recordings, read from `media_shortcuts`:
 * `field` is its download address. A recording without it adds nothing.
 */
export function artifactOf(body: unknown, artifact: "transcript" | "participant_events", field: string): ArtifactState {
  const recordings = isObject(body) && Array.isArray(body.recordings) ? body.recordings.filter(isObject) : [];
  const urls: string[] = [];
  for (const recording of recordings) {
    const shortcuts = isObject(recording.media_shortcuts) ? recording.media_shortcuts : null;
    const media = shortcuts && isObject(shortcuts[artifact]) ? shortcuts[artifact] : null;
    if (!media) continue;
    const code = isObject(media.status) ? text(media.status.code) : null;
    if (code === "failed") return { state: "failed" };
    if (code !== "done") return { state: "pending" };
    const url = isObject(media.data) ? httpsAddress(media.data[field]) : null;
    if (url) urls.push(url);
  }
  return { state: "ready", urls };
}

const participantName = (v: unknown): string | null => {
  const name = isObject(v) ? text(v.name) : null;
  return name && name.length <= 200 ? name : null;
};

/** A transcript file: one block per speaker's run of words. */
export function parseTranscript(body: unknown): TranscriptSegment[] | null {
  if (!Array.isArray(body)) return null;
  return body
    .slice(0, MAX_SEGMENTS)
    .filter(isObject)
    .flatMap((block) => {
      const words = Array.isArray(block.words) ? block.words.filter(isObject) : [];
      const spoken = words.map((w) => text(w.text)).filter((w): w is string => w !== null);
      if (!spoken.length) return [];
      const first = words[0];
      const start = isObject(first.start_timestamp) ? seconds(first.start_timestamp.relative) : null;
      return [{ speaker: participantName(block.participant) ?? "Participant", text: spoken.join(" "), start }];
    });
}

/** A participants file: each name once. */
export function parseParticipants(body: unknown): string[] {
  if (!Array.isArray(body)) return [];
  const names = new Set<string>();
  for (const raw of body.slice(0, MAX_PARTICIPANTS)) {
    const name = participantName(raw);
    if (name) names.add(name);
  }
  return [...names];
}
