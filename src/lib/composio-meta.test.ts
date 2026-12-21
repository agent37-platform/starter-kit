import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { condenseMetaTool, condenseMetaTools } from "./composio-meta.ts";

type Tool = { name: string; description: string; inputSchema: { properties: Record<string, unknown>; required?: string[] } };
const { tools } = JSON.parse(readFileSync(new URL("./__fixtures__/composio-meta-tools.json", import.meta.url), "utf8")) as { tools: Tool[] };
const byName = (name: string) => tools.find((t) => t.name === name)!;
const size = (x: unknown) => JSON.stringify(x).length;

test("the three long meta tools lose ≥ 4 500 characters and keep every rule they carried", () => {
  const before = size(tools);
  const after = size(tools.map(condenseMetaTool));
  assert.ok(before - after >= 4_500, `${before - after}`);
  const search = (condenseMetaTool(byName("COMPOSIO_SEARCH_TOOLS")) as Tool).description;
  for (const rule of [/before ever saying an app is not available/, /search_strategy "tool_search"/, /known_fields/, /COMPOSIO_GET_TOOL_SCHEMAS/, /paginate/, /COMPOSIO_MULTI_EXECUTE_TOOL/, /COMPOSIO_MANAGE_CONNECTIONS/, /generate_id: true/, /session_id/]) assert.match(search, rule);
  const multi = (condenseMetaTool(byName("COMPOSIO_MULTI_EXECUTE_TOOL")) as Tool).description;
  for (const rule of [/up to 50 in parallel/, /STRICTLY schema-compliant/, /ACTIVE connection/, /markdown links/, /stop, no workaround/]) assert.match(multi, rule);
  const manage = (condenseMetaTool(byName("COMPOSIO_MANAGE_CONNECTIONS")) as Tool).description;
  for (const rule of [/add \(default/, /list \(/, /rename \(account_id and alias\)/, /remove \(account_id\)/, /redirect_url as a markdown link/, /only when the account is ACTIVE/]) assert.match(manage, rule);
});

test("the member's own list of connected apps is carried over word for word", () => {
  const search = (condenseMetaTool(byName("COMPOSIO_SEARCH_TOOLS")) as Tool).description;
  assert.match(search, /^- User has manually connected the apps: gmail, googlecalendar\. Prefer these apps when intent is unclear\.$/m);
  const none = condenseMetaTool({ ...byName("COMPOSIO_SEARCH_TOOLS"), description: byName("COMPOSIO_SEARCH_TOOLS").description.replace(/^- User has manually.*$/m, "") }) as Tool;
  assert.doesNotMatch(none.description, /\{apps\}|manually connected/);
});

test("only optional telemetry arguments go; required ones and the rest stay", () => {
  const multi = condenseMetaTool(byName("COMPOSIO_MULTI_EXECUTE_TOOL")) as Tool;
  assert.deepEqual(Object.keys(multi.inputSchema.properties).sort(), ["session_id", "sync_response_to_workbench", "tools"]);
  const search = condenseMetaTool(byName("COMPOSIO_SEARCH_TOOLS")) as Tool;
  assert.deepEqual(Object.keys(search.inputSchema.properties).sort(), ["queries", "search_strategy", "session"]);
  for (const t of tools) for (const r of t.inputSchema.required ?? []) assert.ok(r in (condenseMetaTool(t) as Tool).inputSchema.properties, `${t.name}.${r}`);
});

test("a description Composio has rewritten, a short meta tool or any other tool is left as it came", () => {
  const changed = { ...byName("COMPOSIO_SEARCH_TOOLS"), description: "A whole new text." };
  assert.deepEqual(condenseMetaTool(changed), changed);
  for (const name of ["COMPOSIO_GET_TOOL_SCHEMAS", "COMPOSIO_WAIT_FOR_CONNECTIONS"]) assert.deepEqual(condenseMetaTool(byName(name)), byName(name));
  const other = { name: "GMAIL_FETCH_EMAILS", description: "Splitting guidelines" };
  assert.deepEqual(condenseMetaTool(other), other);
});

test("a tools/list answer is condensed in JSON and in server-sent events; anything else passes", () => {
  const answer = { jsonrpc: "2.0", id: 1, result: { tools } };
  const json = JSON.parse(condenseMetaTools(JSON.stringify(answer), "application/json")) as { result: { tools: Tool[] } };
  assert.ok(size(json.result.tools) < size(tools) - 4_500);
  const sse = condenseMetaTools(`event: message\ndata: ${JSON.stringify(answer)}\n\n`, "text/event-stream");
  assert.ok(sse.length < size(answer) - 4_500);
  const call = JSON.stringify({ jsonrpc: "2.0", id: 2, result: { content: [] } });
  assert.equal(condenseMetaTools(call, "application/json"), call);
});
