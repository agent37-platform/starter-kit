import assert from "node:assert/strict";
import { test } from "node:test";
import { configOf, pickTriggerConfig, slugOfValue, typeGroups, typeValue, type TriggerType } from "./trigger-types.ts";
import { draftOf, pickCreate, triggerAccounts, triggerPayload } from "./triggers.ts";
import type { IntegrationConnection } from "./types";

const field = (over: Partial<TriggerType["fields"][number]>) => ({ key: "k", title: "K", description: null, type: "string" as const, required: false, enum: null, default: null, minimum: null, maximum: null, ...over });
const drive: TriggerType = {
  slug: "googledrive_file_created_trigger",
  name: "File Created",
  description: "",
  toolkit: "googledrive",
  mode: "polling",
  requiresSetup: false,
  fields: [field({ key: "folder_id", title: "Dossier", required: true }), field({ key: "interval", title: "Intervalle", type: "integer", minimum: 1, maximum: 60 }), field({ key: "labels", title: "Étiquettes", type: "string[]" }), field({ key: "shared", title: "Partagés", type: "boolean" })],
};

test("types groupés par application, sans doublon des sources dédiées", () => {
  const gmail = { ...drive, slug: "gmail_new_gmail_message", toolkit: "gmail" };
  const slack = { ...drive, slug: "slack_receive_message", toolkit: "slack", mode: "realtime" as const };
  assert.deepEqual(typeGroups([slack, gmail, drive]).map((g) => [g.toolkit, g.types.map((t) => t.slug)]), [["googledrive", [drive.slug]], ["slack", [slack.slug]]]);
  assert.equal(slugOfValue(typeValue("slack_receive_message")), "slack_receive_message");
  assert.equal(slugOfValue("gmail"), null);
});

test("réglage saisi : requis, nombres bornés, listes, cases ; vide omis", () => {
  assert.deepEqual(configOf(drive, { folder_id: " abc ", interval: "5", labels: "a, b;a", shared: true }), { config: { folder_id: "abc", interval: 5, labels: ["a", "b"], shared: true } });
  assert.deepEqual(configOf(drive, { folder_id: "abc", interval: "" }), { config: { folder_id: "abc" } });
  assert.ok("error" in configOf(drive, {}));
  assert.ok("error" in configOf(drive, { folder_id: "a", interval: "1.5" }));
  assert.ok("error" in configOf(drive, { folder_id: "a", interval: "99" }));
});

test("événement d'application : type exigé, nom du type par défaut, comptes de son application", () => {
  const d = { ...draftOf(null), source: "composio" as const, instruction: "Range le fichier." };
  assert.ok("error" in triggerPayload(d));
  const out = triggerPayload({ ...d, composioSlug: drive.slug }, drive.name);
  assert.equal("body" in out && out.body.name, "File Created");
  const conns = [{ id: "ca_1", status: "ACTIVE", toolkitSlug: "googledrive" }, { id: "ca_2", status: "ACTIVE", toolkitSlug: "slack" }] as IntegrationConnection[];
  assert.deepEqual(triggerAccounts(conns, "composio", "googledrive").map((a) => a.id), ["ca_1"]);
  assert.deepEqual(triggerAccounts(conns, "composio"), []);
});

test("🔒 type et réglage transmis seulement pour la source composio, valeurs simples bornées", () => {
  const base = { expert: "djeneba", name: "n", instruction: "i" };
  assert.deepEqual(pickCreate({ ...base, source: "composio", composioSlug: drive.slug, triggerConfig: { folder_id: "x", nested: { a: 1 }, "bad key": 1, list: ["a", 2] } }), {
    ...base,
    source: "composio",
    composioSlug: drive.slug,
    triggerConfig: { folder_id: "x", list: ["a"] },
  });
  assert.deepEqual(pickCreate({ ...base, source: "composio", composioSlug: "../x" }), { ...base, source: "composio" });
  assert.deepEqual(pickCreate({ ...base, source: "webhook", composioSlug: drive.slug }), { ...base, source: "webhook" });
  assert.equal(pickTriggerConfig(["x"]), undefined);
});
