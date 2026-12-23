import "server-only";
import { withTimeout } from "@/lib/fetch-timeout";
import { MeetingBotError, type BotSnapshot, type BotTranscript, type JoinRequest, type MeetingBotFailure, type MeetingBots, type TranscriptSegment } from "@/lib/meetings/bots";
import { isBotId } from "@/lib/meetings/record";
import { recallApiKey, recallRegion } from "@/lib/runtime-config";
import { botCamera } from "./camera";
import { artifactOf, createBotBody, parseBotDetail, parseCreatedBot, parseParticipants, parseTranscript, recallBase } from "./wire";

// The note-taking bots at Recall.ai (one that speaks shows its voice page): one HTTP access (`Authorization: Token`), the bot's state, its transcript and
// participants (files Recall hands out under signed addresses, read without the key), and the bot's end.

export const TIMEOUT_MS = 20_000;
const MAX_BODY_BYTES = 20 * 1024 * 1024;

const failureOf = (status: number): MeetingBotFailure =>
  status === 429 || status === 507 ? "busy" : status === 400 || status === 403 || status === 404 || status === 405 || status === 409 || status === 422 ? "refused" : "unavailable";

function botPath(botId: string, action = ""): string {
  if (!isBotId(botId)) throw new MeetingBotError("refused", "Invalid bot id");
  return `/bot/${botId}/${action ? `${action}/` : ""}`;
}

export async function request(path: string, init: RequestInit = {}): Promise<Response> {
  const key = recallApiKey();
  if (!key) throw new MeetingBotError("unavailable", "RECALL_API_KEY is not set");
  const base = recallBase(recallRegion());
  if (!base) throw new MeetingBotError("unavailable", "RECALL_REGION is not set or unknown");
  try {
    return await fetch(
      `${base}${path}`,
      withTimeout(
        {
          ...init,
          headers: { Authorization: `Token ${key}`, Accept: "application/json", ...(init.body ? { "Content-Type": "application/json" } : {}) },
          cache: "no-store",
        },
        TIMEOUT_MS,
      ),
    );
  } catch (e) {
    throw new MeetingBotError("unavailable", `Recall ${path}: ${e instanceof Error ? e.message : String(e)}`);
  }
}

export async function jsonOf(res: Response, what: string): Promise<unknown> {
  if (Number(res.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) {
    await res.body?.cancel().catch(() => undefined);
    throw new MeetingBotError("unavailable", `Recall ${what}: oversized answer`);
  }
  const body = await res.text();
  if (body.length > MAX_BODY_BYTES) throw new MeetingBotError("unavailable", `Recall ${what}: oversized answer`);
  try {
    return body ? JSON.parse(body) : null;
  } catch {
    throw new MeetingBotError("unavailable", `Recall ${what}: unreadable answer (${res.status})`);
  }
}

export async function failed(res: Response, path: string): Promise<never> {
  const detail = await res.text().catch(() => "");
  throw new MeetingBotError(failureOf(res.status), `Recall ${path}: ${res.status} ${detail.slice(0, 500)}`);
}

async function drain(res: Response): Promise<void> {
  await res.body?.cancel().catch(() => undefined);
}

/** The bot as Recall describes it. */
async function botDetail(botId: string): Promise<unknown> {
  const path = botPath(botId);
  const res = await request(path);
  if (!res.ok) return failed(res, path);
  return jsonOf(res, path);
}

/** A file under a signed address from the bot's detail (no key sent). */
async function download(url: string): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(url, withTimeout({ redirect: "error", cache: "no-store" }, TIMEOUT_MS));
  } catch (e) {
    throw new MeetingBotError("unavailable", `Recall download: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (!res.ok) {
    await drain(res);
    throw new MeetingBotError("unavailable", `Recall download: ${res.status}`);
  }
  return jsonOf(res, "download");
}

export async function leaveCall(botId: string): Promise<void> {
  const path = botPath(botId, "leave_call");
  const res = await request(path, { method: "POST" });
  await drain(res);
  // 400: the bot never started or has ended already; 404: Recall no longer knows it.
  if (!res.ok && res.status !== 400 && res.status !== 404) throw new MeetingBotError(failureOf(res.status), `Recall ${path}: ${res.status}`);
}

export const recallBots: MeetingBots = {
  async join(join: JoinRequest): Promise<string> {
    if (join.voice && join.voice.provider !== "recall") throw new MeetingBotError("refused", "A Recall bot speaks with its voice page only");
    const path = "/bot/";
    const body = createBotBody(join, join.voice ? null : await botCamera(join.imageUrl));
    const res = await request(path, { method: "POST", body: JSON.stringify(body) });
    if (!res.ok) return failed(res, path);
    const botId = parseCreatedBot(await jsonOf(res, path));
    if (!botId || !isBotId(botId)) throw new MeetingBotError("unavailable", `Recall ${path}: no bot id`);
    return botId;
  },

  async snapshot(botId: string): Promise<BotSnapshot> {
    const snapshot = parseBotDetail(await botDetail(botId), Date.now());
    if (!snapshot) throw new MeetingBotError("unavailable", `Recall bot ${botId}: unreadable detail`);
    return snapshot;
  },

  async transcript(botId: string): Promise<BotTranscript> {
    const artifact = artifactOf(await botDetail(botId), "transcript", "download_url");
    if (artifact.state === "pending") return { state: "pending" };
    if (artifact.state === "failed") {
      console.error(`[recall] transcript of ${botId}: failed at Recall`);
      return { state: "none" };
    }
    const segments: TranscriptSegment[] = [];
    for (const url of artifact.urls) {
      const parsed = parseTranscript(await download(url));
      if (!parsed) throw new MeetingBotError("unavailable", `Recall bot ${botId}: unreadable transcript`);
      segments.push(...parsed);
    }
    return segments.length ? { state: "ready", segments } : { state: "none" };
  },

  async participants(botId: string): Promise<string[]> {
    const artifact = artifactOf(await botDetail(botId), "participant_events", "participants_download_url");
    if (artifact.state !== "ready") return [];
    const names = new Set<string>();
    for (const url of artifact.urls) for (const name of parseParticipants(await download(url))) names.add(name);
    return [...names];
  },

  /** Deletes what Recall keeps of the bot (recording, transcript); 404 and 409 (already deleting) are done. */
  async forget(botId: string): Promise<void> {
    const path = botPath(botId, "delete_media");
    const res = await request(path, { method: "POST" });
    await drain(res);
    if (!res.ok && res.status !== 404 && res.status !== 409) throw new MeetingBotError(failureOf(res.status), `Recall ${path}: ${res.status}`);
  },

  async reschedule(botId: string, joinAt: string, link: string): Promise<void> {
    const path = botPath(botId);
    const res = await request(path, { method: "PATCH", body: JSON.stringify({ join_at: joinAt, meeting_url: link }) });
    if (!res.ok) return failed(res, path);
    await drain(res);
  },

  /** Deletes a bot not yet sent; one Recall has already sent (405) is taken out of the call instead. */
  async cancelScheduled(botId: string): Promise<void> {
    const path = botPath(botId);
    const res = await request(path, { method: "DELETE" });
    await drain(res);
    if (res.ok || res.status === 404) return;
    if (res.status === 405) return leaveCall(botId);
    throw new MeetingBotError(failureOf(res.status), `Recall ${path}: ${res.status}`);
  },
};
