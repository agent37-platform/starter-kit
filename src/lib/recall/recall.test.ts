import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { parseWebhookEvent, signatureMatches } from "./webhook.ts";
import { artifactOf, botName, createBotBody, parseBotDetail, parseCreatedBot, parseParticipants, parseTranscript, recallBase, salonBotBody, WEB_VARIANT } from "./wire.ts";

const BOT = "6f1c2d3e-4a5b-4c6d-8e9f-0a1b2c3d4e5f";
const NOW = Date.parse("2026-12-21T15:00:00Z");

test("région : seules celles de Recall donnent une adresse", () => {
  assert.equal(recallBase("eu-central-1"), "https://eu-central-1.recall.ai/api/v1");
  for (const region of [undefined, "", "eu-west-1", "evil.com/x"]) assert.equal(recallBase(region), null, String(region));
});

test("création : nom nettoyé, message dans le chat, visage en caméra, attributs en metadata, transcription Recall, conservation bornée", () => {
  const body = createBotBody(
    { link: "https://meet.google.com/mjw-tdio-qvv", name: "Djénéba <IA>", imageUrl: null, message: "Bonjour", attributes: { agent: "a1", profile: "c__djeneba", meeting: "261118-152927" }, joinAt: "2026-12-22T09:00:00Z" },
    "QUJD",
  );
  assert.equal(body.meeting_url, "https://meet.google.com/mjw-tdio-qvv");
  assert.equal(body.bot_name, "Djénéba IA");
  assert.equal(body.join_at, "2026-12-22T09:00:00Z");
  assert.deepEqual(body.metadata, { agent: "a1", profile: "c__djeneba", meeting: "261118-152927" });
  assert.deepEqual(body.chat, { on_bot_join: { send_to: "everyone", message: "Bonjour" } });
  assert.deepEqual(body.automatic_video_output, { in_call_recording: { kind: "jpeg", b64_data: "QUJD" }, in_call_not_recording: { kind: "jpeg", b64_data: "QUJD" } });
  assert.deepEqual(body.automatic_leave, { waiting_room_timeout: 600, everyone_left_timeout: { timeout: 60 } });
  assert.deepEqual(body.recording_config, {
    transcript: { provider: { recallai_streaming: { mode: "prioritize_accuracy", language_code: "auto" } } },
    retention: { type: "timed", hours: 24 },
  });
});

test("création : sans visage ni heure, ni caméra ni join_at", () => {
  const body = createBotBody({ link: "https://teams.microsoft.com/l/meetup-join/x", name: "Djénéba", imageUrl: null, message: "", attributes: {} }, null);
  assert.equal("automatic_video_output" in body, false);
  assert.equal("join_at" in body, false);
  assert.equal("chat" in body, false);
  assert.equal(botName("x".repeat(150)).length, 100);
});

test("création : l’identifiant rendu", () => {
  assert.equal(parseCreatedBot({ id: BOT }), BOT);
  assert.equal(parseCreatedBot({ bot_id: BOT }), null);
});

const changes = (...codes: [string, string][]) => codes.map(([code, at]) => ({ code, sub_code: null, created_at: at }));

test("état : programmé, en route, salle d’attente, en réunion, fini ; arrivée et départ datés ; metadata lue", () => {
  const metadata = { agent: "a1", profile: "c__djeneba", meeting: "261118-152927", count: 3 };
  assert.equal(parseBotDetail({ id: BOT, join_at: "2026-12-21T16:00:00Z", status_changes: [], metadata }, NOW)?.status, "scheduled");
  assert.equal(parseBotDetail({ id: BOT, join_at: "2026-12-21T14:59:00Z", status_changes: [] }, NOW)?.status, "joining");
  assert.equal(parseBotDetail({ id: BOT, status_changes: changes(["joining_call", "2026-12-21T15:00:01Z"], ["in_waiting_room", "2026-12-21T15:00:05Z"]) }, NOW)?.status, "inwaitingroom");
  const live = parseBotDetail({ id: BOT, status_changes: changes(["joining_call", "2026-12-21T15:00:01Z"], ["in_call_not_recording", "2026-12-21T15:00:10Z"], ["in_call_recording", "2026-12-21T15:00:12Z"]), metadata }, NOW);
  assert.equal(live?.status, "recording");
  assert.equal(live?.joinedAt, Date.parse("2026-12-21T15:00:10Z"));
  assert.equal(live?.endedAt, null);
  assert.deepEqual(live?.attributes, { agent: "a1", profile: "c__djeneba", meeting: "261118-152927" });
  const over = parseBotDetail({ id: BOT, status_changes: changes(["in_call_recording", "2026-12-21T15:00:12Z"], ["call_ended", "2026-12-21T16:00:00Z"], ["done", "2026-12-21T16:00:30Z"]) }, NOW);
  assert.equal(over?.status, "done");
  assert.equal(over?.endedAt, Date.parse("2026-12-21T16:00:00Z"));
});

test("état : une salle de sous-groupe ne cache pas l’état ; un échec à l’entrée ; un détail illisible", () => {
  assert.equal(parseBotDetail({ id: BOT, status_changes: changes(["in_call_recording", "2026-12-21T15:00:12Z"], ["breakout_room_entered", "2026-12-21T15:10:00Z"]) }, NOW)?.status, "recording");
  const fatal = parseBotDetail({ id: BOT, status_changes: changes(["joining_call", "2026-12-21T15:00:01Z"], ["fatal", "2026-12-21T15:00:20Z"]) }, NOW);
  assert.equal(fatal?.status, "failed");
  assert.equal(fatal?.joinedAt, null);
  assert.equal(parseBotDetail({ status_changes: [] }, NOW), null);
  assert.equal(parseBotDetail([], NOW), null);
});

const recording = (artifact: string, code: string, data: Record<string, unknown> | null) => ({ id: "r1", media_shortcuts: { [artifact]: { status: { code }, data } } });

test("transcription : prête, en cours, en échec, absente", () => {
  const url = "https://eu-central-1.recall.ai/files/t.json?sig=1";
  assert.deepEqual(artifactOf({ recordings: [recording("transcript", "done", { download_url: url })] }, "transcript", "download_url"), { state: "ready", urls: [url] });
  assert.deepEqual(artifactOf({ recordings: [recording("transcript", "processing", null)] }, "transcript", "download_url"), { state: "pending" });
  assert.deepEqual(artifactOf({ recordings: [recording("transcript", "failed", null)] }, "transcript", "download_url"), { state: "failed" });
  assert.deepEqual(artifactOf({ recordings: [] }, "transcript", "download_url"), { state: "ready", urls: [] });
  assert.deepEqual(artifactOf({ recordings: [recording("transcript", "done", { download_url: "http://x/t.json" })] }, "transcript", "download_url"), { state: "ready", urls: [] });
});

test("transcription : un bloc par orateur, mots joints, début relatif", () => {
  const file = [
    { participant: { id: 1, name: "Aïcha" }, words: [{ text: "Bonjour", start_timestamp: { relative: 1.5 } }, { text: "à tous", start_timestamp: { relative: 2 } }] },
    { participant: { id: 2, name: null }, words: [{ text: "Merci", start_timestamp: { relative: 4 } }] },
    { participant: { id: 3, name: "Vide" }, words: [] },
  ];
  assert.deepEqual(parseTranscript(file), [
    { speaker: "Aïcha", text: "Bonjour à tous", start: 1.5 },
    { speaker: "Participant", text: "Merci", start: 4 },
  ]);
  assert.equal(parseTranscript({ transcript: [] }), null);
});

test("participants : chaque nom une fois", () => {
  assert.deepEqual(parseParticipants([{ id: 1, name: "Aïcha" }, { id: 2, name: "Aïcha" }, { id: 3, name: null }, { id: 4, name: "Moussa" }]), ["Aïcha", "Moussa"]);
  assert.deepEqual(parseParticipants({}), []);
});

const SECRET_KEY = Buffer.from("cle-de-test-recall-32-octets!!!!");
const SECRET = `whsec_${SECRET_KEY.toString("base64")}`;
const sign = (id: string, ts: string, body: string) => `v1,${createHmac("sha256", SECRET_KEY).update(`${id}.${ts}.${body}`).digest("base64")}`;

test("webhook : signature de l’espace acceptée, corps changé, horodatage ancien ou secret faux refusés", () => {
  const body = JSON.stringify({ event: "bot.done", data: { bot: { id: BOT, metadata: {} } } });
  const ts = String(Math.floor(NOW / 1000));
  const good = { id: "msg_2abc", timestamp: ts, signature: sign("msg_2abc", ts, body) };
  assert.equal(signatureMatches(body, good, SECRET, NOW), true);
  assert.equal(signatureMatches(body, { ...good, signature: `v1,AAAA ${good.signature}` }, SECRET, NOW), true);
  assert.equal(signatureMatches(`${body} `, good, SECRET, NOW), false);
  assert.equal(signatureMatches(body, good, SECRET, NOW + 6 * 60_000), false);
  assert.equal(signatureMatches(body, good, "whsec_AAAA", NOW), false);
  assert.equal(signatureMatches(body, good, "pas-un-secret", NOW), false);
  assert.equal(signatureMatches(body, { ...good, id: "../x" }, SECRET, NOW), false);
  assert.equal(signatureMatches(body, { ...good, signature: null }, SECRET, NOW), false);
});

test("webhook : le robot et ses attributs d’un événement de robot ou de transcription ; rien sinon", () => {
  const metadata = { agent: "a1", profile: "c__djeneba", meeting: "261118-152927", n: 1 };
  assert.deepEqual(parseWebhookEvent(JSON.stringify({ event: "bot.in_call_recording", data: { data: { code: "in_call_recording" }, bot: { id: BOT, metadata } } })), {
    event: "bot.in_call_recording",
    botId: BOT,
    attributes: { agent: "a1", profile: "c__djeneba", meeting: "261118-152927" },
  });
  assert.equal(parseWebhookEvent(JSON.stringify({ event: "transcript.done", data: { transcript: { id: "t1" }, bot: { id: BOT } } }))?.botId, BOT);
  assert.equal(parseWebhookEvent(JSON.stringify({ event: "calendar.update", data: { bot: { id: BOT } } })), null);
  assert.equal(parseWebhookEvent(JSON.stringify({ event: "bot.done", bot: { id: BOT } })), null);
  assert.equal(parseWebhookEvent("pas du json"), null);
});

test("robot qui parle : sa page voix est sa caméra et son son, sans image fixe, la transcription gardée", () => {
  const page = "https://mstudio.app.yelema.ai/api/salon-voice?p=abc";
  const body = createBotBody({ link: "https://meet.google.com/abc-defg-hij", name: "Djénéba", imageUrl: null, message: "m", attributes: { meeting: "x" }, voice: { provider: "recall", page } }, "Zm9v");
  assert.deepEqual(body.output_media, { camera: { kind: "webpage", config: { url: page } } });
  assert.deepEqual(body.variant, WEB_VARIANT);
  assert.equal(body.automatic_video_output, undefined);
  assert.ok((body.recording_config as Record<string, unknown>).transcript);
  const silent = createBotBody({ link: "https://meet.google.com/abc-defg-hij", name: "D", imageUrl: null, message: "", attributes: {} }, "Zm9v");
  assert.equal(silent.output_media, undefined);
  assert.ok(silent.automatic_video_output);
});

test("robot d'un Expert de salon : page voix, attributs de l'appel, sortie bornée, aucune transcription", () => {
  const page = "https://mstudio.app.yelema.ai/api/salon-voice?p=abc";
  const body = salonBotBody({ link: "https://meet.google.com/abc-defg-hij", name: "Geneva <x>", message: "Bonjour", attributes: { kind: "salon", call: "c".repeat(300) }, page, maxSeconds: 7200 });
  assert.equal(body.bot_name, "Geneva x");
  assert.deepEqual(body.output_media, { camera: { kind: "webpage", config: { url: page } } });
  assert.deepEqual(body.variant, WEB_VARIANT);
  assert.deepEqual(body.chat, { on_bot_join: { send_to: "everyone", message: "Bonjour" } });
  assert.equal((body.metadata as Record<string, string>).call.length, 200);
  const leave = body.automatic_leave as Record<string, unknown>;
  assert.equal(leave.in_call_recording_timeout, 7200);
  assert.equal(leave.in_call_not_recording_timeout, 7200);
  assert.deepEqual(body.recording_config, { retention: { type: "timed", hours: 24 } });
  assert.equal((salonBotBody({ link: "x", name: "A", message: "", attributes: {}, page, maxSeconds: Number.NaN }).automatic_leave as Record<string, unknown>).in_call_recording_timeout, 600);
});
