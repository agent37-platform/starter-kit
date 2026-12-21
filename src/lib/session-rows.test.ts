import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { parseByProfile, railOf, runsOf, spaceProfile } from "./session-rows.ts";
import type { RunOutcome } from "./routines.ts";

const routineSession = (id: string, at: number) => ({ id: `cron_veille_${id}`, title: "Veille · Oct 16 09:00", preview: null, last_active: at, message_count: 2 });

describe("session rows", () => {
  it("the gateway's grouped answer, both shapes of each part; a bad profile or entry is left out", () => {
    const got = parseByProfile({
      data: {
        default: { sessions: { data: [{ id: "s1", title: "A", last_active: 2 }] }, routines: { outcomes: { r1: "sent", r2: "nope" } } },
        c__fatima: { sessions: [{ id: "s2" }, { nope: 1 }], routines: { r3: "silent" } },
        "../evil": { sessions: [] },
        broken: "x",
      },
    });
    assert.deepEqual([...got.keys()], ["default", "c__fatima"]);
    assert.deepEqual([...got.get("default")!.outcomes], [["r1", "sent"]]);
    assert.equal(got.get("c__fatima")!.sessions.length, 1);
    assert.equal(parseByProfile(null).size, 0);
    assert.equal(parseByProfile({ data: [] }).size, 0);
  });

  it("rail: a routine run only once it delivered; newest first", () => {
    const data = [{ id: "a", title: "Bonjour", last_active: 1 }, routineSession("r1", 3), routineSession("r2", 2), routineSession("r3", 4)];
    const outcomes = new Map<string, RunOutcome>([["cron_veille_r1", "sent"], ["cron_veille_r2", "silent"]]);
    const rail = railOf(data, outcomes);
    assert.deepEqual(rail.map((s) => s.session_id), ["cron_veille_r1", "a"]);
    assert.equal(rail[0].routine, "Veille");
    assert.equal(rail[1].routine, null);
  });

  it("rail: a task handed over is a conversation of its own, its latest run only (12/12); earlier runs sit with the routines", () => {
    const data = [
      { id: "chat", title: "Bonjour", last_active: 1 },
      { id: "w1", title: null, preview: "work kanban task t_f98bdda9", last_active: 3 },
      { id: "w2", title: "Relance des impayés", preview: "work kanban task t_0a1b2c3d", last_active: 2 },
      { id: "w0", title: "Relance des impayés", preview: "work kanban task t_0a1b2c3d", last_active: 0 },
    ];
    const rail = railOf(data, new Map());
    assert.deepEqual(rail.map((s) => [s.session_id, s.title, s.routine ?? null, s.background ?? false, s.handed ?? false]), [
      ["w1", "Tâche confiée", null, false, true],
      ["w2", "Tâche confiée : Relance des impayés", null, false, true],
      ["chat", "Bonjour", null, false, false],
      ["w0", "Relance des impayés", "Tâche de fond : Relance des impayés", true, false],
    ]);
    // It rings like a routine's run: the Expert gets its dot and its notification.
    assert.deepEqual(runsOf(data, new Map()).map((r) => [r.session_id, r.routine, r.silent]), [
      ["w1", "Tâche confiée", false],
      ["w2", "Tâche confiée : Relance des impayés", false],
    ]);
  });

  it("rail: a conversation that opens on a task sheet is a background task named by the sheet (07/12)", () => {
    const sheet = "# Kanban task t_42b5741e: Info à retenir : accès au Drive BYD CI\n\nAssignee: koffi\nStatus:   running";
    const rail = railOf([{ id: "k", title: null, preview: sheet, last_active: 1 }], new Map());
    assert.deepEqual(rail.map((s) => [s.title, s.handed ?? false]), [["Tâche confiée : Info à retenir : accès au Drive BYD CI", true]]);
  });

  it("rail: a conversation that only mentions a task sheet stays a conversation", () => {
    const quoted = "Peux-tu relire ceci ?\n# Kanban task t_42b5741e: Accès au Drive\nAssignee: koffi";
    const inline = "La fiche # Kanban task t_42b5741e: Accès au Drive est vide";
    const rail = railOf([
      { id: "q", title: null, preview: quoted, last_active: 2 },
      { id: "i", title: null, preview: inline, last_active: 1 },
    ], new Map());
    assert.deepEqual(rail.map((s) => s.background ?? false), [false, false]);
  });

  it("runs: outcome known says silent or not; unknown is pending; capped", () => {
    const data = Array.from({ length: 30 }, (_, i) => routineSession(`r${i}`, i));
    const runs = runsOf([...data, { id: "chat", title: "Bonjour" }], new Map<string, RunOutcome>([["cron_veille_r29", "sent"], ["cron_veille_r28", "failed"]]));
    assert.equal(runs.length, 20);
    assert.deepEqual(runs[0], { session_id: "cron_veille_r29", routine: "Veille", last_active: 29, message_count: 2, silent: false });
    assert.equal(runs[1].silent, true);
    assert.equal(runs[2].pending, true);
  });

  it("the home space is keyed by an empty profile", () => {
    assert.equal(spaceProfile(null), "");
    assert.equal(spaceProfile("default"), "");
    assert.equal(spaceProfile("c__x"), "c__x");
  });
});

it("le fil : la conversation d'un appel y est, nommée « Appel du … » ; les autres sessions d'appel non (Leslie, 20/11)", () => {
  const rows = railOf(
    [
      { id: "c1", title: "Transcription appel vocal", preview: "Transcription exacte de l'appel vocal du 20/11/2026 à 14:05 UTC (pour mémoire…)", last_active: 3 },
      { id: "c2", title: null, preview: "Demande faite pendant un appel vocal : ta réponse sera lue", last_active: 2 },
      { id: "c3", title: null, preview: "Exact transcript of the voice call", started_at: Date.UTC(2026, 10, 19, 9, 30) / 1000, last_active: 1 },
    ],
    new Map()
  );
  assert.deepEqual(rows.map((r) => [r.session_id, r.title]), [["c1", "Appel du 20 nov. à 14:05"], ["c3", "Appel du 19 nov. à 09:30"]]);

  it("« Bot Chat » in the list and the header reads as the message's subject (Leslie, 10/12)", () => {
    const rail = railOf([{ id: "b", title: "Bot Chat", preview: "Veille des appels d'offres du 9/12 : aucun nouvel avis dans la gamme SACRI.", last_active: 1 }], new Map());
    assert.equal(rail[0]!.title, "Veille des appels d'offres du 9/12");
  });
});

describe("empty conversations (Salif, Mstudio, 10/12)", () => {
  it("an engine conversation with nothing in it is not in the list", () => {
    const rail = railOf([
      { id: "local-0eeaaf5b", title: null, preview: null, last_active: 3 },
      { id: "s0", title: null, preview: "", message_count: 0, last_active: 2 },
      { id: "local-1f", title: null, preview: "Point du matin", last_active: 1 },
      { id: "s1", title: null, preview: null, last_active: 0 },
    ], new Map());
    assert.deepEqual(rail.map((r) => r.session_id), ["local-1f", "s1"]);
  });
});

