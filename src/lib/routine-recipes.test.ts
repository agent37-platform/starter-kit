import assert from "node:assert/strict";
import { test } from "node:test";
import { activationOf, connectedNeeds, RECIPES, recipeOffers } from "./routine-recipes.ts";
import { cronParts, type Routine } from "./routines.ts";

const routine = (name: string, over: Partial<Routine> = {}): Routine => ({
  id: name.toLowerCase().replace(/\W+/g, "-"),
  name,
  task: "Fais le point.",
  summary: "Fais le point.",
  skills: [],
  attachment: null,
  schedule: "30 7 * * 1",
  enabled: false,
  suggested: true,
  lastRunAt: null,
  nextRunAt: null,
  ...over,
});
const ids = (o: { offers: { recipe: { id: string } }[] }) => o.offers.map((x) => x.recipe.id);

test("connections: Gmail or Outlook read mail, Google Agenda or Outlook the agenda", () => {
  assert.deepEqual([...connectedNeeds(["GMAIL", null])], ["mail"]);
  assert.deepEqual([...connectedNeeds(["googlecalendar"])], ["agenda"]);
  assert.deepEqual([...connectedNeeds(["outlook"])].sort(), ["agenda", "mail"]);
  assert.equal(connectedNeeds(["slack"]).size, 0);
});

test("nothing plugged in: only the recipes that need no tool, the others said missing", () => {
  const out = recipeOffers([], new Set());
  assert.deepEqual(ids(out), ["reporting-hebdo", "echeances-7j"]);
  assert.deepEqual(out.missing.map((r) => r.id), ["briefing-matin", "relances"]);
});

test("the briefing needs mail OR agenda; relances need mail", () => {
  assert.deepEqual(ids(recipeOffers([], new Set(["agenda"]))), ["briefing-matin", "reporting-hebdo", "echeances-7j"]);
  assert.deepEqual(ids(recipeOffers([], new Set(["mail"]))), ["briefing-matin", "reporting-hebdo", "relances", "echeances-7j"]);
});

test("the expert's own paused pack routine is the recipe, with its own schedule", () => {
  const pack = routine("Ce qui attend une réponse", { schedule: "30 8 * * 1-5" });
  const lundi = routine("Point du lundi");
  const { offers } = recipeOffers([pack, lundi], new Set(["mail"]));
  const relances = offers.find((o) => o.recipe.id === "relances")!;
  assert.equal(relances.routine, pack);
  assert.equal(offers.find((o) => o.recipe.id === "reporting-hebdo")!.schedule, "30 7 * * 1");
  assert.deepEqual(activationOf(relances, "adjoua"), { kind: "enable", routine: pack });
});

test("a recipe already set up (on, or paused by the member) is not offered again", () => {
  const on = routine("Échéances à 7 jours", { suggested: false, enabled: true });
  const paused = routine("Reporting hebdomadaire", { suggested: false, enabled: false });
  assert.deepEqual(ids(recipeOffers([on, paused], new Set())), []);
});

test("without a pack routine, one click creates the recipe as a routine the form can edit", () => {
  const offer = recipeOffers([], new Set(["mail"])).offers.find((o) => o.recipe.id === "briefing-matin")!;
  const act = activationOf(offer, "adjoua");
  assert.equal(act.kind, "create");
  if (act.kind !== "create") return;
  assert.deepEqual({ ...act.body, task: "" }, { expert: "adjoua", name: "Briefing du matin", task: "", skills: [], attachment: null, schedule: "30 7 * * 1-5" });
  assert.match(act.body.task, /Rien ne part vers l'extérieur sans l'accord écrit/);
});

test("every recipe: an editable schedule, a prompt Hermes accepts, no sending of its own", () => {
  for (const r of RECIPES) {
    assert.ok(cronParts(r.schedule), r.id);
    assert.ok(r.task.length < 5_000, r.id);
    assert.ok(r.pack.test(r.name), `${r.id} finds itself once created`);
    assert.doesNotMatch(r.task, /envoie (le|un|ce) (mail|message)/i, r.id);
  }
});
