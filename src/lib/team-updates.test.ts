import assert from "node:assert/strict";
import { test } from "node:test";

import { NO_MARKS } from "./chat-marks.ts";
import { EMPTY_ACTIVITY, expertActivity, type ActivityState } from "./activity.ts";
import { digHome, digMessage, dugChatProject, isProposalNote, isUpdatesHost, noteHome, teamProposalTitle, teamProposals, unreadUpdates, updatesHost, updatesMode, updatesSpaces } from "./team-updates.ts";

type E = { agentId: string; profileId: string; catalogueKey: string | null; displayName: string };
const dje: E = { agentId: "a1", profileId: "unifood__djeneba", catalogueKey: "djeneba", displayName: "Aminata" };
const fat: E = { agentId: "a1", profileId: "unifood__fatima", catalogueKey: "fatima", displayName: "Fatima" };
const kof: E = { agentId: "a1", profileId: "unifood__koffi", catalogueKey: null, displayName: "Koffi" };
const team = [fat, dje, kof];

const run = (id: string, at: number, extra: Record<string, unknown> = {}) => ({ session_id: id, title: id, routine: "Veille", last_active: at, ...extra });

test("Djénéba is found by her catalogue key or profile, never her display name", () => {
  assert.equal(isUpdatesHost(dje), true);
  assert.equal(isUpdatesHost({ profileId: "x__djeneba" }), true);
  assert.equal(isUpdatesHost({ profileId: "x__koffi", catalogueKey: null }), false);
  assert.equal(updatesHost(team), dje);
  assert.equal(updatesHost([fat, kof]), null);
});

test("only Djénéba shows Updates, for the whole team", () => {
  assert.deepEqual(updatesMode(team, "a1", dje.profileId), { show: true, team: true });
  assert.deepEqual(updatesMode(team, "a1", fat.profileId), { show: false, team: false });
  assert.deepEqual(updatesMode(team, "a1", null), { show: false, team: false });
  assert.deepEqual(updatesSpaces(team, "a1", dje.profileId), team);
  assert.deepEqual(updatesSpaces(team, "a1", fat.profileId), []);
});

test("without Djénéba, each Expert keeps its own Updates", () => {
  assert.deepEqual(updatesMode([fat, kof], "a1", fat.profileId), { show: true, team: false });
  assert.deepEqual(updatesSpaces([fat, kof], "a1", fat.profileId), [fat]);
});

test("proposals of every Expert, newest first, archived and background out", () => {
  const spaces = [
    { expert: fat, sessions: [run("f1", 100), run("f2", 300), { session_id: "f3", title: "Bonjour", last_active: 900 }] },
    { expert: dje, sessions: [run("d1", 200_000), run("d2", 50, { background: true })] },
    { expert: kof, sessions: [run("k1", 250)] },
  ];
  const marks = { ...NO_MARKS, archived: ["a1|unifood__koffi|k1"] };
  const all = teamProposals(spaces, marks);
  assert.deepEqual(all.map((p) => p.session.session_id), ["d1", "f2", "f1"]);
  assert.equal(all[1].expert, fat);
  assert.equal(all[1].key, "a1|unifood__fatima|f2");
});

test("taken up: still a card (a link), no longer fresh nor counted", () => {
  const spaces = [{ expert: fat, sessions: [run("f1", 100), run("f2", 300)] }, { expert: dje, sessions: [run("d1", 200)] }];
  const marks = { ...NO_MARKS, dug: ["a1|unifood__fatima|f2"], later: ["a1|unifood__djeneba|d1"] };
  assert.equal(teamProposals(spaces, marks).length, 3);
  assert.deepEqual(teamProposals(spaces, marks, { fresh: true }).map((p) => p.session.session_id), ["d1", "f1"]);
  const unread = new Set(["a1|unifood__fatima|f1", "a1|unifood__fatima|f2", "a1|unifood__djeneba|d1"]);
  assert.equal(unreadUpdates(spaces, marks, (k) => unread.has(k)), 1);
});

const FK = (sid: string) => `a1|unifood__fatima|${sid}`;
const state = (): ActivityState => ({
  ...EMPTY_ACTIVITY,
  unread: { [FK("f0")]: { at: 300, kind: "routine" }, [FK("c1")]: { at: 200, kind: "reply" }, [FK("f9")]: { at: 100, kind: "routine" } },
  notes: {
    [FK("f0")]: { at: 300, kind: "routine", text: "+18 %", routine: "Les ventes montent" },
    [FK("c1")]: { at: 200, kind: "reply", text: "Voici le plan", routine: null },
    [FK("f9")]: { at: 100, kind: "routine", text: "Avis Google", routine: "Deux avis" },
  },
});

test("a proposal not taken up is a card of Updates; an answer, a silent run or a taken one is not", () => {
  assert.equal(isProposalNote({ key: "k", agentId: "a1", profile: "p", kind: "routine" }, []), true);
  assert.equal(isProposalNote({ key: "k", agentId: "a1", profile: "p", kind: "routine", silent: true }, []), false);
  assert.equal(isProposalNote({ key: "k", agentId: "a1", profile: "p", kind: "reply" }, []), false);
  assert.equal(isProposalNote({ key: "k", agentId: "a1", profile: "p", kind: "routine" }, ["k"]), false);
});

test("with Djénéba, a proposal counts and opens on her row; without her, on its own Expert", () => {
  const n = { key: FK("f0"), agentId: "a1", profile: fat.profileId, kind: "routine" };
  assert.deepEqual(noteHome(n, dje, []), { agentId: "a1", profile: dje.profileId, updates: true });
  assert.deepEqual(noteHome(n, null, []), { agentId: "a1", profile: fat.profileId, updates: false });
  assert.deepEqual(noteHome({ ...n, kind: "reply" }, dje, []), { agentId: "a1", profile: fat.profileId, updates: false });
});

test("the Experts menu: Fatima keeps her answers and taken proposals, Djénéba gets the others", () => {
  const dug = [FK("f9")];
  const homeOf = (i: Parameters<typeof noteHome>[0]) => noteHome(i, dje, dug);
  const f = expertActivity(state(), "a1", fat.profileId, homeOf);
  assert.equal(f.unread, 2);
  assert.equal(f.waiting?.sessionId, "c1");
  const d = expertActivity(state(), "a1", dje.profileId, homeOf);
  assert.equal(d.unread, 1);
  assert.equal(d.waiting?.sessionId, "f0");
  // Without Djénéba, as today.
  assert.equal(expertActivity(state(), "a1", fat.profileId).unread, 3);
  assert.equal(expertActivity(state(), "a1", fat.profileId, (i) => noteHome(i, null, dug)).unread, 3);
});

test("the bell names who proposes", () => {
  assert.equal(teamProposalTitle("Fatima", "Les ventes montent"), "Fatima propose : Les ventes montent");
  assert.equal(teamProposalTitle("Fatima", null), "Fatima vous propose");
});

test("« Creuser » goes to Djénéba when the card names another Expert, accents aside, as a whole word", () => {
  const mam = { agentId: "a1", profileId: "unifood__mamadou", catalogueKey: "mamadou", displayName: "Mamadou" };
  const ade = { agentId: "a1", profileId: "unifood__adele", catalogueKey: "adele", displayName: "Adèle" };
  const crew = [...team, mam, ade];
  assert.equal(digHome("Je propose de caler la campagne avec Mamadou avant vendredi.", fat, crew, dje), "host");
  assert.equal(digHome("Voir avec ADELE pour le budget.", fat, crew, dje), "host");
  // A compound first name is a person.
  assert.equal(digHome("Voir avec Adèle-Marie pour le budget.", fat, crew, dje), "proposer");
  // Inside another word, never.
  assert.equal(digHome("Les Mamadoulais ont signé.", fat, crew, dje), "proposer");
  // A person of the client who is no Expert.
  assert.equal(digHome("Relancer Christelle sur le devis.", fat, crew, dje), "proposer");
  // The proposer naming himself.
  assert.equal(digHome("Fatima a préparé trois relances.", fat, crew, dje), "proposer");
  // Without Djénéba, always the proposer.
  assert.equal(digHome("Avec Mamadou.", fat, [fat, mam], null), "proposer");
});

test("a renamed Expert is found by the name shown, and by its catalogue name", () => {
  const vic = { agentId: "a1", profileId: "sacri__kouassi", catalogueKey: "kouassi", displayName: "Victor", defaultName: "Kouassi" };
  const crew = [...team, vic];
  assert.equal(digHome("Victor a trouvé deux offres.", fat, crew, dje), "host");
  assert.equal(digHome("Kouassi a trouvé deux offres.", fat, crew, dje), "host");
  // Djénéba renamed Aminata: naming her sends the card to her too.
  assert.equal(digHome("Aminata pourra le mettre à l'agenda.", fat, crew, dje), "host");
});

test("an Expert named in several words by the catalogue is found by that whole name, never by its first common word", () => {
  const noel = { agentId: "a1", profileId: "unifood__pere-noel", catalogueKey: "pere-noel", displayName: "Père Noël", defaultName: "Père Noël" };
  const crew = [...team, noel];
  assert.equal(digHome("Une vidéo du Père Noël pour vos clients.", fat, crew, dje), "host");
  assert.equal(digHome("Un cadeau pour le père de famille.", fat, crew, dje), "proposer");
  // Renamed, by the first word shown and by the catalogue's whole name.
  const nico = { ...noel, displayName: "Nicolas Mensah" };
  assert.equal(digHome("Nicolas a écrit le conte.", fat, [...team, nico], dje), "host");
  assert.equal(digHome("Le Père Noël a écrit le conte.", fat, [...team, nico], dje), "host");
  assert.equal(digHome("Le père a écrit le conte.", fat, [...team, nico], dje), "proposer");
});

test("Djénéba's own proposal stays hers, whatever it names", () => {
  assert.equal(digHome("Rien de particulier.", dje, team, dje), "host");
  assert.equal(digHome("Fatima et Koffi doivent se voir.", dje, team, dje), "host");
});

test("the first message with Djénéba names who proposed what, then the card in plain words", () => {
  assert.equal(digMessage("Fatima Traoré", " Relance Orange ", ""), "Creusons ce point de Fatima : « Relance Orange »");
  assert.equal(
    digMessage("Fatima", "Relance", "  Voir **Mamadou** demain.\n\n\n\n<yelema-card>{}</yelema-card>Ensuite le devis.  "),
    "Creusons ce point de Fatima : « Relance »\n\nVoir Mamadou demain.\n\nEnsuite le devis."
  );
  const long = digMessage("Koffi", "Long", "a".repeat(3000));
  assert.ok(long.length < 1600);
  assert.ok(long.endsWith("…"));
});

test("the conversation dug with Djénéba is filed in her project, never one the member opened meanwhile", () => {
  const pending = { projectId: "p1", known: ["s1", "s2"] };
  assert.equal(dugChatProject(pending, "s9"), "p1");
  assert.equal(dugChatProject(pending, "s2"), null);
});
