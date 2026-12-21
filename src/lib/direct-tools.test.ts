import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { extractComposioCalls } from "./composio-usage.ts";
import { formatEmailCalls } from "./composio-email.ts";
import {
  addDirectTools,
  chooseAccount,
  DIRECT_CATALOGUE,
  DIRECT_READS,
  directCall,
  directTools,
  directToolsEnabled,
  isReadOnly,
  isReadSlug,
  MAX_DIRECT_SCHEMA_CHARS,
  pickDirectTools,
  runDirectCall,
  SEARCH_TOOL,
  slimTool,
  type DirectAccount,
  type DirectTool,
  type RawTool,
} from "./direct-tools.ts";

const LONG = "Very long guidance. ".repeat(60);
const raw = (slug: string, extra: Record<string, unknown> = {}): RawTool => ({
  slug,
  description: `${slug}: ${LONG}`,
  inputParameters: {
    type: "object",
    title: "Request",
    properties: {
      query: { type: "string", title: "Query", description: LONG, examples: ["from:x", "is:unread"], default: "x".repeat(200) },
      max_results: { type: "integer", description: "How many.", default: 10 },
      filters: { type: "array", items: { type: "object", title: "Filter", properties: { title: { type: "string", description: LONG, example: "a" } } } },
      ...extra,
    },
    required: ["query"],
  },
});
const size = (tools: readonly DirectTool[]): number => tools.reduce((n, t) => n + JSON.stringify(t).length, 0);
const ACCOUNTS: DirectAccount[] = [
  { id: "ca_gmail_pro", toolkit: "gmail", alias: "Pro" },
  { id: "ca_gmail_perso", toolkit: "gmail", alias: "perso" },
  { id: "ca_cal", toolkit: "googlecalendar", alias: null },
];
const rpc = (name: string, args: unknown) => JSON.stringify({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name, arguments: args } });
const textOf = (answer: Record<string, unknown>) => JSON.parse((answer.result as { content: { text: string }[] }).content[0].text);

test("both switches are needed, and the instance must be named exactly", () => {
  assert.equal(directToolsEnabled("on"), true);
  assert.equal(directToolsEnabled(" ON "), true);
  assert.equal(directToolsEnabled(undefined), false);
  assert.equal(directToolsEnabled("off"), false);
  assert.equal(directToolsEnabled(""), false);
});

test("a read slug is marked, a write or a mixed one is not", () => {
  for (const slug of ["GMAIL_FETCH_EMAILS", "GOOGLECALENDAR_EVENTS_LIST", "GOOGLESHEETS_BATCH_GET", "GOOGLEDRIVE_DOWNLOAD_FILE", "NOTION_QUERY_DATABASE_WITH_FILTER"]) assert.equal(isReadSlug(slug), true, slug);
  for (const slug of ["GMAIL_SEND_EMAIL", "GOOGLESHEETS_VALUES_UPDATE", "HUBSPOT_CREATE_LIST", "SLACK_CHAT_POST_MESSAGE", "GOOGLEDRIVE_UPLOAD_FILE"]) assert.equal(isReadSlug(slug), false, slug);
});

test("a schema is trimmed: short descriptions, no titles nor examples, long defaults gone, required kept", () => {
  const tool = slimTool(raw("GMAIL_FETCH_EMAILS"))!;
  const schema = tool.inputSchema as { title?: string; required: string[]; properties: Record<string, Record<string, unknown>> };
  assert.equal(tool.name, "GMAIL_FETCH_EMAILS");
  assert.ok(tool.description.length <= 300);
  assert.deepEqual(tool.annotations, { readOnlyHint: true });
  assert.equal(schema.title, undefined);
  assert.deepEqual(schema.required, ["query"]);
  assert.ok((schema.properties.query.description as string).length <= 90);
  assert.equal(schema.properties.query.examples, undefined);
  assert.equal(schema.properties.query.default, undefined);
  assert.equal(schema.properties.max_results.default, 10);
  // A property that happens to be called `title` is a property, not a schema title.
  const nested = (schema.properties.filters.items as { title?: string; properties: Record<string, Record<string, unknown>> });
  assert.equal(nested.title, undefined);
  assert.equal(nested.properties.title.type, "string");
  assert.equal(nested.properties.title.example, undefined);
  assert.equal(schema.properties.account.type, "string");
  assert.equal(slimTool(raw("GMAIL_SEND_EMAIL"))!.annotations, undefined);
});

test("a heavy tool loses optional properties, last first, never a required one", () => {
  const many = Object.fromEntries(Array.from({ length: 120 }, (_, i) => [`field_${i}`, { type: "string", description: LONG }]));
  const heavy = raw("HUBSPOT_CREATE_CONTACT", many);
  (heavy.inputParameters as { required: string[] }).required = ["query", "field_119"];
  const tool = slimTool(heavy)!;
  const properties = (tool.inputSchema as { properties: Record<string, unknown> }).properties;
  assert.ok(JSON.stringify(tool).length <= 3_000);
  assert.ok("query" in properties && "field_119" in properties && "account" in properties);
  assert.ok(!("field_118" in properties));
  assert.match(tool.description, /COMPOSIO_GET_TOOL_SCHEMAS/);
});

const FILE_OBJECT = { type: "object", title: "File", description: "File to upload.", file_uploadable: true, properties: { name: { type: "string" }, mimetype: { type: "string" }, s3key: { type: "string" } }, required: ["name", "mimetype", "s3key"] };
const propertiesOf = (tool: DirectTool) => (tool.inputSchema as { properties: Record<string, Record<string, unknown>> }).properties;

// Composio's own shapes: every argument optional, listed by length of name, the file argument heavy.
const optional = (names: readonly string[]) => Object.fromEntries(names.map((name) => [name, { type: "string", description: LONG }]));
const composioShape = (slug: string, names: readonly string[], required: string[] = []): RawTool => ({
  slug,
  description: LONG,
  inputParameters: { type: "object", properties: { ...optional(names), ...(names.includes("attachment") ? { attachment: { anyOf: [FILE_OBJECT, { type: "array", items: FILE_OBJECT }], description: LONG } } : {}) }, required },
});

const LATER = Array.from({ length: 12 }, (_, i) => `later_option_${i}`);

// Served sizes measured on Composio's schemas (2026-12-05), in characters.
const MEASURED: Record<string, number> = {
  GMAIL_FETCH_EMAILS: 2415, GMAIL_SEND_EMAIL: 2900, GMAIL_FETCH_MESSAGE_BY_MESSAGE_ID: 1042, GMAIL_CREATE_EMAIL_DRAFT: 2945, GMAIL_REPLY_TO_THREAD: 2164,
  GOOGLECALENDAR_EVENTS_LIST: 2692, GOOGLECALENDAR_CREATE_EVENT: 2977, GOOGLEDRIVE_FIND_FILE: 2795, GOOGLEDRIVE_UPLOAD_FILE: 1478, GOOGLEDRIVE_DOWNLOAD_FILE: 1681,
  GOOGLESHEETS_BATCH_GET: 1842, GOOGLESHEETS_VALUES_UPDATE: 2779, NOTION_SEARCH_NOTION_PAGE: 2299, NOTION_QUERY_DATABASE_WITH_FILTER: 2578,
};

test("a member of Gmail, Agenda, Drive, Sheets and Notion is served every read of those apps; under a tighter ceiling each app keeps its first", () => {
  const sized = (slug: string): DirectTool => {
    const bare: DirectTool = { name: slug, description: "", inputSchema: {} };
    return { ...bare, description: "x".repeat(MEASURED[slug] - JSON.stringify(bare).length) };
  };
  const apps = ["gmail", "googlecalendar", "googledrive", "googlesheets", "notion"];
  const all = new Map(apps.map((t) => [t, DIRECT_CATALOGUE[t].map(sized)]));
  const served = pickDirectTools(all, new Set(apps));
  assert.deepEqual(served.map((t) => t.name), apps.flatMap((t) => DIRECT_CATALOGUE[t]));
  assert.equal(size(served), 17_344);
  assert.ok(size(served) <= MAX_DIRECT_SCHEMA_CHARS);
  const tight = pickDirectTools(all, new Set(apps), 13_000).map((t) => t.name);
  assert.deepEqual(tight, ["GMAIL_FETCH_EMAILS", "GOOGLECALENDAR_EVENTS_LIST", "GOOGLEDRIVE_FIND_FILE", "GOOGLESHEETS_BATCH_GET", "NOTION_SEARCH_NOTION_PAGE"]);
});

test("a tool with no schema still takes an account, one with its own `account` is not served", () => {
  assert.deepEqual(Object.keys((slimTool({ slug: "SLACK_LIST_CHANNELS" })!.inputSchema as { properties: object }).properties), ["account"]);
  assert.equal(slimTool(raw("GMAIL_FETCH_EMAILS", { account: { type: "string" } })), null);
});

test("connected apps are served in turn under the ceiling, in catalogue order", () => {
  const lane = (toolkit: string) => DIRECT_CATALOGUE[toolkit].map((slug) => slimTool(raw(slug))!);
  const all = new Map(Object.keys(DIRECT_CATALOGUE).map((t) => [t, lane(t)]));
  const picked = pickDirectTools(all, new Set(["googlecalendar", "gmail"]));
  assert.deepEqual(picked.map((t) => t.name), [...DIRECT_CATALOGUE.gmail, ...DIRECT_CATALOGUE.googlecalendar]);
  assert.ok(size(pickDirectTools(all, new Set(Object.keys(DIRECT_CATALOGUE)))) <= MAX_DIRECT_SCHEMA_CHARS);
  // A tight ceiling: one tool per app before a second of any.
  const one = JSON.stringify(lane("gmail")[0]).length;
  const tight = pickDirectTools(all, new Set(["gmail", "googlecalendar", "googledrive"]), one * 3 + 200);
  assert.deepEqual(tight.map((t) => t.name), ["GMAIL_FETCH_EMAILS", "GOOGLECALENDAR_EVENTS_LIST", "GOOGLEDRIVE_FIND_FILE"]);
  assert.deepEqual(pickDirectTools(all, new Set(["unknownapp"])), []);
});

function service(over: { fail?: (slugs: readonly string[]) => boolean; accounts?: () => Promise<DirectAccount[]> } = {}) {
  const asked: string[][] = [];
  const of = directTools({
    loadTools: async (slugs) => {
      asked.push([...slugs]);
      if (over.fail?.(slugs)) throw new Error("composio 400");
      // Composio answers in its own order, and knows nothing of an unknown slug.
      return [...slugs].reverse().filter((s) => s !== "GMAIL_FETCH_MESSAGE_BY_MESSAGE_ID").map((s) => raw(s));
    },
    listAccounts: over.accounts ?? (async () => ACCOUNTS),
  });
  return { of, asked };
}

test("the member's list holds its connected apps only, the same from one call to the next, schemas read once", async () => {
  const { of, asked } = service();
  const first = await of.of("user:1");
  const second = await of.of("user:1");
  assert.deepEqual(first.tools.map((t) => t.name), ["GMAIL_FETCH_EMAILS", "GOOGLECALENDAR_EVENTS_LIST"]);
  assert.equal(JSON.stringify(first.tools), JSON.stringify(second.tools));
  assert.equal(asked.length, 2);
  assert.deepEqual(first.accounts, ACCOUNTS);
});

test("a refused batch is asked slug by slug; a toolkit that fails whole is left out; no accounts, no direct tools", async () => {
  const bySlug = service({ fail: (slugs) => slugs.length > 1 || slugs[0] === "GMAIL_FETCH_EMAILS" });
  const names = (await bySlug.of.of("user:1")).tools.map((t) => t.name);
  assert.deepEqual(names, ["GOOGLECALENDAR_EVENTS_LIST"]);
  const noGmail = service({ fail: (slugs) => slugs[0].startsWith("GMAIL_") });
  assert.deepEqual((await noGmail.of.of("user:1")).tools.map((t) => t.name), [...DIRECT_CATALOGUE.googlecalendar]);
  const down = service({ accounts: async () => Promise.reject(new Error("composio down")) });
  assert.deepEqual(await down.of.of("user:1"), { tools: [], accounts: [] });
});

test("only a single call of a catalogued slug is a direct call", () => {
  assert.deepEqual(directCall(rpc("GMAIL_FETCH_EMAILS", { query: "x" })), { id: 7, name: "GMAIL_FETCH_EMAILS", args: { query: "x" } });
  assert.deepEqual(directCall(rpc("GMAIL_FETCH_EMAILS", null))?.args, {});
  assert.equal(directCall(rpc("COMPOSIO_MULTI_EXECUTE_TOOL", { tools: [] })), null);
  assert.equal(directCall(rpc("GMAIL_DELETE_EVERYTHING", {})), null);
  assert.equal(directCall(`[${rpc("GMAIL_FETCH_EMAILS", {})}]`), null);
  assert.equal(directCall(JSON.stringify({ method: "tools/list" })), null);
  assert.equal(directCall("{not json"), null);
});

const LIST = { jsonrpc: "2.0", id: 1, result: { tools: [{ name: SEARCH_TOOL, description: "Search tools." }, { name: "COMPOSIO_MULTI_EXECUTE_TOOL", description: "Run." }] } };
test("the read table names every catalogued slug; only its reads are marked, the verbs deciding outside it", () => {
  const catalogued = Object.values(DIRECT_CATALOGUE).flat();
  assert.deepEqual(Object.keys(DIRECT_READS).sort(), [...catalogued].sort());
  assert.deepEqual(
    catalogued.filter(isReadOnly).sort(),
    ["GMAIL_FETCH_EMAILS", "GMAIL_FETCH_MESSAGE_BY_MESSAGE_ID", "GOOGLECALENDAR_EVENTS_LIST", "GOOGLEDRIVE_DOWNLOAD_FILE", "GOOGLEDRIVE_FIND_FILE", "GOOGLESHEETS_BATCH_GET", "NOTION_QUERY_DATABASE_WITH_FILTER", "NOTION_SEARCH_NOTION_PAGE", "OUTLOOK_LIST_MESSAGES", "SLACK_LIST_CHANNELS"]
  );
  // A free write is still a write: never run in parallel.
  for (const slug of ["GMAIL_CREATE_EMAIL_DRAFT", "GOOGLESHEETS_VALUES_UPDATE", "HUBSPOT_CREATE_CONTACT", "GOOGLECALENDAR_CREATE_EVENT", "OUTLOOK_CREATE_DRAFT"]) {
    assert.equal(isReadOnly(slug), false, slug);
    assert.equal("annotations" in slimTool(raw(slug))!, false, slug);
  }
  assert.deepEqual(slimTool(raw("OUTLOOK_LIST_MESSAGES"))!.annotations, { readOnlyHint: true });
  assert.equal(isReadOnly("TRELLO_GET_BOARD"), true);
  assert.equal(isReadOnly("TRELLO_ADD_CARD"), false);
});

// Frozen copy of the experts' image: yelema-hermes, image/yelema-context/yelema_context/classes-outils.json.
const IMAGE_CLASSES = JSON.parse(readFileSync(new URL("./__fixtures__/classes-outils.json", import.meta.url), "utf8")) as { outils: Record<string, string>; accord_si_invites: string[] };

test("every catalogued tool has its class in the image's table, and no read needs an agreement there", () => {
  const catalogued = Object.values(DIRECT_CATALOGUE).flat();
  for (const slug of catalogued) assert.ok(Object.hasOwn(IMAGE_CLASSES.outils, slug), slug);
  for (const slug of catalogued.filter(isReadOnly)) {
    assert.equal(IMAGE_CLASSES.outils[slug], "libre", slug);
    assert.equal(IMAGE_CLASSES.accord_si_invites.includes(slug), false, slug);
  }
});

test("a file argument is served as taking a Livrables path: said in a sentence, widened to a string, never trimmed away", () => {
  const upload = propertiesOf(slimTool(raw("GOOGLEDRIVE_UPLOAD_FILE", { file_to_upload: FILE_OBJECT }))!).file_to_upload;
  assert.match(upload.description as string, /^Accepte directement le chemin d'un fichier de tes Livrables.*File to upload\.$/);
  const [shape, text] = upload.anyOf as Record<string, unknown>[];
  assert.deepEqual([shape.type, shape.required, "description" in shape, "title" in shape], ["object", ["name", "mimetype", "s3key"], false, false]);
  assert.deepEqual(text, { type: "string" });
  assert.equal("type" in upload, false);

  // An optional attachment (object or null) gets the string as one more option; one that already takes a string is left.
  const nullable = propertiesOf(slimTool(raw("GMAIL_SEND_EMAIL", { attachment: { anyOf: [FILE_OBJECT, { type: "null" }], default: null } }))!).attachment;
  assert.deepEqual((nullable.anyOf as { type: string }[]).map((o) => o.type), ["object", "null", "string"]);
  assert.equal(nullable.default, null);
  const already = propertiesOf(slimTool(raw("GMAIL_CREATE_EMAIL_DRAFT", { attachment: { type: "string", description: "A file." } }))!).attachment;
  assert.deepEqual(already, { type: "string", description: "Accepte directement le chemin d'un fichier de tes Livrables (~/Livrables/…). A file." });

  // Not invented where Composio declares none, nor on a tool out of the list.
  assert.equal("attachment" in propertiesOf(slimTool(raw("GMAIL_SEND_EMAIL"))!), false);
  assert.deepEqual(propertiesOf(slimTool(raw("OUTLOOK_SEND_EMAIL", { attachment: FILE_OBJECT }))!).attachment.type, "object");

  const many = Object.fromEntries(Array.from({ length: 120 }, (_, i) => [`field_${i}`, { type: "string", description: LONG }]));
  const heavy = slimTool(raw("GMAIL_SEND_EMAIL", { attachment: FILE_OBJECT, ...many }))!;
  assert.ok(JSON.stringify(heavy).length <= 3_000);
  assert.ok("attachment" in propertiesOf(heavy) && !("field_119" in propertiesOf(heavy)));
});

const DIRECT = [slimTool(raw("GMAIL_FETCH_EMAILS"))!, slimTool(raw("GMAIL_SEND_EMAIL"))!];

test("the tool list gets the direct tools and a demoted search tool, as JSON and as events", () => {
  const json = JSON.parse(addDirectTools(JSON.stringify(LIST), "application/json", DIRECT));
  assert.deepEqual(json.result.tools.map((t: { name: string }) => t.name), [SEARCH_TOOL, "COMPOSIO_MULTI_EXECUTE_TOOL", "GMAIL_FETCH_EMAILS", "GMAIL_SEND_EMAIL"]);
  assert.match(json.result.tools[0].description, /^ONLY for an action that is NOT already in your tool list.*Search tools\.$/);
  assert.equal(json.result.tools[1].description, "Run.");
  assert.deepEqual(json.result.tools[2].inputSchema.required, ["query"]);
  // MCP's own shape: the read is annotated, the write carries no annotation at all.
  assert.deepEqual(json.result.tools[2].annotations, { readOnlyHint: true });
  assert.equal("annotations" in json.result.tools[3], false);

  const sse = addDirectTools(`event: message\ndata: ${JSON.stringify(LIST)}\n\n`, "text/event-stream", DIRECT);
  const lines = sse.split("\n");
  assert.equal(lines[0], "event: message");
  const streamed = JSON.parse(lines[1].slice(5)).result.tools;
  assert.equal(streamed.length, 4);
  assert.deepEqual(streamed[2].annotations, { readOnlyHint: true });
  assert.equal("annotations" in streamed[3], false);
  assert.equal(sse.endsWith("\n\n"), true);

  // Twice gives the same list: nothing is added or prefixed again.
  const again = addDirectTools(JSON.stringify(json), "application/json", DIRECT);
  assert.equal(again, JSON.stringify(json));
});

test("with no direct tool the answer is left byte for byte, as is any answer that is not a tool list", () => {
  const spaced = JSON.stringify(LIST, null, 2);
  assert.equal(addDirectTools(spaced, "application/json", []), spaced);
  const sse = `event: message\ndata: ${JSON.stringify(LIST)}\n\n`;
  assert.equal(addDirectTools(sse, "text/event-stream", []), sse);
  const other = JSON.stringify({ jsonrpc: "2.0", id: 1, result: { content: [] } });
  assert.equal(addDirectTools(other, "application/json", DIRECT), other);
  assert.equal(addDirectTools("<html>", "text/html", DIRECT), "<html>");
});

test("an account is chosen by alias or id among the member's own for that app, never another", () => {
  assert.deepEqual(chooseAccount("GMAIL_SEND_EMAIL", undefined, ACCOUNTS), { ok: true });
  assert.deepEqual(chooseAccount("GMAIL_SEND_EMAIL", "", ACCOUNTS), { ok: true });
  assert.deepEqual(chooseAccount("GMAIL_SEND_EMAIL", " pro ", ACCOUNTS), { ok: true, account: "ca_gmail_pro" });
  assert.deepEqual(chooseAccount("GMAIL_SEND_EMAIL", "ca_gmail_perso", ACCOUNTS), { ok: true, account: "ca_gmail_perso" });
  // Another member's account, another app's account, anything that is not a name.
  for (const wanted of ["ca_someone_else", "ca_cal", 42, { id: "ca_gmail_pro" }]) {
    const refused = chooseAccount("GMAIL_SEND_EMAIL", wanted, ACCOUNTS);
    assert.equal(refused.ok, false);
    assert.match((refused as { message: string }).message, /Pro, perso/);
  }
});

test("a send is not a direct call: it goes through Composio's meta tools", () => {
  for (const slug of ["GMAIL_SEND_EMAIL", "GMAIL_CREATE_EMAIL_DRAFT", "GOOGLECALENDAR_CREATE_EVENT", "GOOGLEDRIVE_UPLOAD_FILE"]) {
    assert.equal(directCall(rpc(slug, { recipient_email: "k@x.ci", account: "Pro" })), null, slug);
  }
});

test("an account that is not the member's stops the call before Composio", async () => {
  let ran = false;
  const out = await runDirectCall(directCall(rpc("GMAIL_FETCH_EMAILS", { query: "x", account: "ca_someone_else" }))!, DIRECT[0], ACCOUNTS, async () => {
    ran = true;
    return { data: {}, error: null };
  });
  assert.equal(ran, false);
  assert.equal(out.executed, false);
  assert.equal((out.answer.result as { isError: boolean }).isError, true);
  assert.equal(textOf(out.answer).input_schema, undefined);
});

test("an argument error comes back with the tool's input schema, any other failure without", async () => {
  const call = directCall(rpc("GMAIL_FETCH_EMAILS", { query: "x", max_results: "many" }))!;
  const invalid = await runDirectCall(call, DIRECT[0], ACCOUNTS, async () => ({ data: {}, error: "Invalid request data provided: max_results must be an integer" }));
  assert.equal((invalid.answer.result as { isError: boolean }).isError, true);
  assert.equal(invalid.executed, true);
  assert.match(textOf(invalid.answer).error, /max_results must be an integer/);
  assert.deepEqual(textOf(invalid.answer).input_schema, DIRECT[0].inputSchema);

  const inner = await runDirectCall(call, DIRECT[0], ACCOUNTS, async () => ({ data: { successful: false, error: "Missing required field: query" }, error: null }));
  assert.deepEqual(textOf(inner.answer).input_schema, DIRECT[0].inputSchema);

  const auth = await runDirectCall(call, DIRECT[0], ACCOUNTS, async () => ({ data: {}, error: "No connected account found for gmail" }));
  assert.equal((auth.answer.result as { isError: boolean }).isError, true);
  assert.equal(textOf(auth.answer).input_schema, undefined);

  // A required argument left out is caught here, schema attached, and nothing is run nor declared.
  let ran = false;
  const missing = await runDirectCall(directCall(rpc("GMAIL_FETCH_EMAILS", { max_results: 3 }))!, DIRECT[0], ACCOUNTS, async () => {
    ran = true;
    return { data: {}, error: null };
  });
  assert.equal(ran, false);
  assert.equal(missing.executed, false);
  assert.match(textOf(missing.answer).error, /query/);
  assert.deepEqual(textOf(missing.answer).input_schema, DIRECT[0].inputSchema);
});

test("a call that throws or runs late is answered as an error the expert can read, and still declared", async () => {
  const call = directCall(rpc("GMAIL_FETCH_EMAILS", { query: "x" }))!;
  const down = await runDirectCall(call, DIRECT[0], ACCOUNTS, async () => Promise.reject(new Error("fetch failed")));
  assert.deepEqual({ executed: down.executed, httpStatus: down.httpStatus }, { executed: true, httpStatus: 502 });
  const late = await runDirectCall(call, DIRECT[0], ACCOUNTS, async () => Promise.reject(new DOMException("timed out", "TimeoutError")));
  assert.equal(late.httpStatus, 504);
  assert.equal((late.answer.result as { isError: boolean }).isError, true);
});
