import assert from "node:assert/strict";
import { test } from "node:test";
import type { BuzzEntry } from "../buzz.ts";
import { callBotState, ownsSalonBot, salonBotAttributes } from "./bots.ts";
import { callExperts, launcherNotetaker, MAX_CALL_EXPERTS, notetakerIn, parseSalonKeys } from "./experts.ts";
import { callKey, MAX_TICKET, MAX_TICKET_NAME, openCall, sealCall, ticketName, type CallTicket, type TicketNotes } from "./ticket.ts";
import { CALL_MAX_MINUTES, CALL_MINUTES } from "./meeting.ts";
import { botsStillIn, CALL_HOURS, callAnnouncement, callOver, MAX_SHOWN_CALLS, pastCeiling, recentCalls } from "./view.ts";

const k = (n: number) => n.toString(16).padStart(64, "0");
const expert = (nom: string, membre: string, profil: string, cle: string): BuzzEntry => ({ nom, type: "expert", membre, cles: [cle], profil });

test("experts d'un appel : ceux du salon, une fois chacun, par prénom, 5 au plus", () => {
  const directory: BuzzEntry[] = [
    expert("Geneva (de Christelle)", "m1", "c__geneva", k(1)),
    expert("Adama (d’Aïcha)", "m2", "c__adama", k(2)),
    expert("Hors salon (de Christelle)", "m1", "c__autre", k(3)),
    { nom: "Christelle", type: "personne", membre: "m1", cles: [k(4)] },
    { nom: "Sans profil", type: "expert", membre: "m3", cles: [k(5)] },
    { ...expert("Geneva (de Christelle)", "m1", "c__geneva", k(6)) },
  ];
  const { kept, over } = callExperts(directory, [k(1), k(2), k(4), k(5), k(6)]);
  assert.deepEqual(kept.map((e) => [e.name, e.owner, e.profil]), [
    ["Adama", "Aïcha", "c__adama"],
    ["Geneva", "Christelle", "c__geneva"],
  ]);
  assert.equal(over, 0);
  const many = Array.from({ length: MAX_CALL_EXPERTS + 2 }, (_, i) => expert(`E${i} (de X)`, "m", `p${i}`, k(100 + i)));
  const capped = callExperts(many, many.map((e) => e.cles[0]));
  assert.equal(capped.kept.length, MAX_CALL_EXPERTS);
  assert.equal(capped.over, 2);
});

test("clés du salon envoyées par le navigateur : clés hexadécimales seulement, sans doublon", () => {
  assert.deepEqual(parseSalonKeys([k(1), k(1), k(2)]), [k(1), k(2)]);
  assert.equal(parseSalonKeys([k(1), "pas-une-cle"]), null);
  assert.equal(parseSalonKeys("x"), null);
  assert.equal(parseSalonKeys(Array.from({ length: 201 }, (_, i) => k(i))), null);
});

const SECRET = "un-secret-de-test-assez-long";
const ticket = (at: number): CallTicket => ({
  workspace: "w1",
  salon: "s1",
  call: "c1",
  link: "https://meet.google.com/abc-defg-hij",
  by: "u1",
  at,
  bots: [{ id: "bot_1", name: "Geneva", owner: "Christelle" }],
  failed: ["Adama"],
  notes: { agent: "a1", profile: "c__djeneba", user: "u1", name: "Djénéba", salon: "Ventes", speaks: false, requester: { name: "Awa", email: "awa@x.fr", company: "Acme", logo: null, color: "#5b21b6" } },
  provider: "recall",
});

test("ticket d'appel : scellé, lisible par le serveur seulement, refusé une fois l'appel trop ancien", () => {
  assert.equal(callKey("court"), null);
  const key = callKey(SECRET)!;
  const now = Date.UTC(2026, 11, 4, 10);
  const sealed = sealCall(key, ticket(now));
  assert.doesNotMatch(sealed, /Geneva|meet\.google/);
  assert.deepEqual(openCall(key, sealed, now + 60_000), ticket(now));
  assert.equal(openCall(key, sealed, now + CALL_HOURS * 3_600_000 + 1), null);
  assert.equal(openCall(callKey(`${SECRET}-autre`)!, sealed, now), null);
  const tampered = sealed.slice(0, -2) + (sealed.endsWith("A") ? "BB" : "AA");
  assert.equal(openCall(key, tampered, now), null);
  assert.equal(openCall(key, 42, now), null);
});

test("ticket d'appel : tout ticket scellé se rouvre, même à ses bornes ; hors bornes, il n'est pas scellé", () => {
  const key = callKey(SECRET)!;
  const now = Date.UTC(2026, 11, 4, 10);
  const long = "😀".repeat(MAX_TICKET_NAME);
  assert.equal(Array.from(ticketName(`  ${long}😀😀 `)).length, MAX_TICKET_NAME);
  assert.equal(ticketName(" Djénéba "), "Djénéba");
  const widest: CallTicket = {
    workspace: "w".repeat(128),
    salon: "s".repeat(128),
    call: "c".repeat(64),
    link: `https://meet.google.com/${"a".repeat(2048 - 24)}`,
    by: "u".repeat(128),
    at: now,
    bots: Array.from({ length: MAX_CALL_EXPERTS }, (_, i) => ({ id: `${i}`.padEnd(128, "b"), name: long, owner: long })),
    failed: Array.from({ length: MAX_CALL_EXPERTS }, () => long),
    notes: {
      agent: "a".repeat(128),
      profile: "p".repeat(128),
      user: "u".repeat(128),
      name: long,
      salon: long,
      speaks: true,
      requester: { name: long, email: `${"e".repeat(243)}@exemple.fr`, company: long, logo: `https://x.fr/${"l".repeat(2048 - 13)}`, color: "#".padEnd(16, "a") },
    },
    provider: "meetstream",
  };
  const sealed = sealCall(key, widest);
  assert.ok(sealed.length <= MAX_TICKET);
  assert.deepEqual(openCall(key, sealed, now), widest);
  assert.throws(() => sealCall(key, { ...widest, bots: [{ id: "bot_1", name: `${long}x`, owner: null }] }), /out of bounds/);
  assert.throws(() => sealCall(key, { ...widest, failed: [...widest.failed, "x"] }), /out of bounds/);
  const withProfile = { ...widest, bots: [{ id: "bot_1", name: "Geneva", owner: null, profile: "yelema__geneva" }] };
  assert.deepEqual(openCall(key, sealCall(key, withProfile), now), withProfile);
  assert.throws(() => sealCall(key, { ...widest, bots: [{ id: "bot_1", name: "Geneva", owner: null, profile: "../x" }] }), /out of bounds/);
  assert.throws(() => sealCall(key, { ...widest, bots: [{ id: "../x", name: "A", owner: null }] }), /out of bounds/);
  assert.throws(() => sealCall(key, { ...widest, notes: { ...widest.notes!, requester: { ...widest.notes!.requester, email: `x${widest.notes!.requester.email}` } } }), /out of bounds/);
  assert.deepEqual(openCall(key, sealCall(key, { ...widest, notes: null }), now)?.notes, null);
  assert.throws(() => sealCall(key, { ...widest, notes: { ...widest.notes!, salon: `${long}x` } }), /out of bounds/);
  const { salon: _salon, speaks: _speaks, ...older } = widest.notes!;
  const reopened = openCall(key, sealCall(key, { ...widest, notes: older as TicketNotes }), now)?.notes;
  assert.equal(reopened?.salon, null);
  assert.equal(reopened?.speaks, false);
  assert.throws(() => sealCall(key, { ...widest, notes: { ...widest.notes!, speaks: "oui" as unknown as boolean } }), /out of bounds/);
  const { provider: _provider, ...beforeProvider } = widest;
  assert.equal(openCall(key, sealCall(key, beforeProvider as CallTicket), now)?.provider, "meetstream");
  assert.throws(() => sealCall(key, { ...widest, provider: "zoom" as unknown as CallTicket["provider"] }), /out of bounds/);
});

test("robots d'un appel : portent leur client, suivis ou sortis seulement s'ils appartiennent à cet appel", () => {
  const owner = { workspace: "w1", salon: "s1", call: "c1" };
  const attributes = salonBotAttributes({ ...owner, by: "u1", expert: "c__geneva" });
  assert.deepEqual(attributes, { kind: "salon", workspace: "w1", salon: "s1", call: "c1", by: "u1", expert: "c__geneva" });
  const bot = (status: string, a = attributes) => ({ status, joinedAt: null, endedAt: null, attributes: a });
  assert.equal(ownsSalonBot(bot("InMeeting"), owner), true);
  assert.equal(ownsSalonBot(bot("InMeeting"), { ...owner, workspace: "w2" }), false);
  assert.equal(ownsSalonBot(bot("InMeeting"), { ...owner, salon: "s2" }), false);
  assert.equal(ownsSalonBot(bot("InMeeting"), { ...owner, call: "c2" }), false);
  assert.equal(ownsSalonBot(bot("InMeeting", { ...attributes, kind: "notes" }), owner), false);
  assert.equal(callBotState(bot("Joining")), "arriving");
  assert.equal(callBotState(bot("InWaitingRoom")), "waiting");
  assert.equal(callBotState(bot("InMeeting")), "present");
  assert.equal(callBotState(bot("Stopped")), "gone");
  assert.equal(callBotState(bot("Denied")), "gone");
});

test("message du salon : le lien, les Experts appelés, ceux qui n'ont pas pu venir", () => {
  assert.equal(
    callAnnouncement({ link: "https://meet.google.com/abc-defg-hij", bots: [{ id: "1", name: "Geneva", owner: null, state: "arriving" }, { id: "2", name: "Adama", owner: null, state: "arriving" }], failed: ["Mariam"] }),
    "Appel en cours : https://meet.google.com/abc-defg-hij\nExperts appelés : Geneva et Adama.\nMariam n’a pas pu rejoindre l’appel.",
  );
  assert.equal(callAnnouncement({ link: "https://x", bots: [], failed: [] }), "Appel en cours : https://x");
  assert.equal(callAnnouncement({ link: "https://x", bots: [], failed: [], notes: { name: "Djénéba", state: "waiting", problem: null } }), "Appel en cours : https://x\nDjénéba prendra les notes et fera le compte rendu.");
  assert.equal(callAnnouncement({ link: "https://x", bots: [], failed: [], notes: { name: "Djénéba", state: "failed", problem: "occupée" } }), "Appel en cours : https://x\nDjénéba n’a pas pu rejoindre l’appel : pas de compte rendu.");
});

test("prise de notes d'un appel : l'Expert de la personne qui lance qui prend les notes, dans le salon ou non", () => {
  const directory: BuzzEntry[] = [
    { nom: "Christelle", type: "personne", membre: "m1", cles: [k(1), k(2)] },
    { nom: "Aïcha", type: "personne", membre: "m2", cles: [k(3)] },
    expert("Djénéba (d’Aïcha)", "m2", "c__djeneba", k(4)),
    expert("Adama (de Christelle)", "m1", "c__adama", k(5)),
    expert("Djénéba (de Christelle)", "m1", "c__djeneba", k(6)),
  ];
  const notetaker = (profil: string) => profil.endsWith("djeneba");
  const mine = launcherNotetaker(directory, [k(1), k(2)], notetaker);
  assert.deepEqual(mine, { profil: "c__djeneba", name: "Djénéba", membre: "m1" });
  assert.equal(launcherNotetaker(directory.filter((e) => e.membre !== "m1" || e.type === "personne"), [k(1), k(2)], notetaker), null);
  assert.equal(launcherNotetaker(directory, [k(9)], notetaker), null);
  // In the salon, the launcher's own notetaker speaks and takes the minutes; another member's is only an Expert.
  const { kept } = callExperts(directory, [k(4), k(5), k(6)]);
  assert.deepEqual(notetakerIn(kept, mine), { profil: "c__djeneba", name: "Djénéba", owner: "Christelle", membre: "m1" });
  assert.equal(notetakerIn(callExperts(directory, [k(4), k(5)]).kept, mine), null);
  assert.equal(notetakerIn(kept, null), null);
});

test("appels en cours : les derniers annoncés par un membre, récents, trois au plus", () => {
  const now = 1_800_000_000;
  const member = (a: string) => a !== "inconnu";
  const thread = [
    { at: now - 100, author: "m1", call: "ancien" },
    { at: now - 50, author: "m1" },
    { at: now - 10, author: "m2", call: "dernier" },
    { at: now - 8, author: "inconnu", call: "faux" },
    { at: now - 5, author: "m1", call: "dernier" },
  ];
  assert.deepEqual(recentCalls(thread, now, member), ["dernier", "ancien"]);
  const many = Array.from({ length: 6 }, (_, i) => ({ at: now - i, author: "m1", call: `c${i}` }));
  assert.deepEqual(recentCalls(many, now, member), ["c0", "c1", "c2"]);
  assert.equal(MAX_SHOWN_CALLS, 3);
  assert.deepEqual(recentCalls([{ at: now - CALL_HOURS * 3600 - 1, author: "m1", call: "x" }], now, member), []);
  assert.deepEqual(recentCalls([{ at: now, author: "m1" }], now, member), []);
  assert.deepEqual(recentCalls(null, now, member), []);
});

test("plafond d'un appel : ses Experts encore là sont sortis passé la durée maximale", () => {
  const at = Date.UTC(2026, 11, 4, 10);
  assert.equal(pastCeiling(at, at + CALL_MAX_MINUTES * 60_000 - 1), false);
  assert.equal(pastCeiling(at, at + CALL_MAX_MINUTES * 60_000), true);
  const states = new Map<string, "present" | "gone">([["a", "gone"], ["b", "present"]]);
  assert.deepEqual(botsStillIn([{ id: "a" }, { id: "b" }, { id: "c" }], states).map((b) => b.id), ["b", "c"]);
});

test("appel terminé : tous ses Experts sortis ; sans Expert, une fois son heure prévue passée", () => {
  const at = Date.UTC(2026, 11, 4, 10);
  assert.equal(callOver([{ state: "gone" }, { state: "gone" }], at, at), true);
  assert.equal(callOver([{ state: "gone" }, { state: "present" }], at, at + 10 * 3_600_000), false);
  assert.equal(callOver([], at, at + CALL_MINUTES * 60_000 - 1), false);
  assert.equal(callOver([], at, at + CALL_MINUTES * 60_000), true);
});
