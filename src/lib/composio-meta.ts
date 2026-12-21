// Composio's meta tools as the experts see them: same rules, a quarter of the words (≈ 5 000 characters off every
// model call). A description whose marker is gone (Composio changed it) is left as Composio wrote it.
import { mapRpcAnswer } from "./livrables-bridge.ts";

type Json = Record<string, unknown>;

const CONNECTED_APPS = /^- User has manually connected the apps: .*$/m;

const SEARCH =
  "Finds the Composio tools for a task (500+ apps: Google Workspace, Microsoft Outlook/Teams, Slack, Notion, GitHub, HubSpot…) with an execution plan and pitfalls. " +
  "Call it before ever saying an app is not available; call it again when the task changes (new session) or a tool is missing (same queries, search_strategy \"tool_search\").\n" +
  "{apps}" +
  "Queries: one query = one tool call, hidden prerequisites included (\"get issue\" before \"update issue\"); the app named in each; in English; identifiers in known_fields (\"channel_name: general\"), never in use_case.\n" +
  "Then: follow the returned plan and pitfalls; give each tool STRICTLY its complete input schema (a schemaRef: COMPOSIO_GET_TOOL_SCHEMAS first); paginate to the end when completeness is implied. " +
  "Run the tools with COMPOSIO_MULTI_EXECUTE_TOOL; a toolkit without an ACTIVE connection goes through COMPOSIO_MANAGE_CONNECTIONS first.\n" +
  "session: {generate_id: true} for a new task, else {id: \"…\"}; the returned session_id goes in every later meta tool call.";

const MULTI =
  "Runs tools found by COMPOSIO_SEARCH_TOOLS, up to 50 in parallel when logically independent (no ordering, no output feeding another tool of the same call). " +
  "Exact slugs and STRICTLY schema-compliant arguments, never invented or placeholder values: resolve required inputs first. " +
  "The toolkit needs an ACTIVE connection (else COMPOSIO_MANAGE_CONNECTIONS). Prefer it to custom API calls or scripts. " +
  "Cite sources as markdown links next to the text. A restriction in the response: tell the person and stop, no workaround.";

const MANAGE =
  "Connects or manages the person's app accounts (several per toolkit), only once COMPOSIO_SEARCH_TOOLS reports no active connection, with the exact toolkit slug it returned. " +
  "Actions: add (default, new auth link, account limit enforced), list (ids, aliases, statuses; no side effect), rename (account_id and alias), remove (account_id). " +
  "After add: the redirect_url as a markdown link in your final answer of the turn, and ask the person to reply once done; then action \"list\", and go on only when the account is ACTIVE. " +
  "Never run a toolkit tool without an ACTIVE connection.";

/** Per tool: the marker that proves the description is the one this text condenses, the text, the optional arguments dropped. */
const CONDENSED: Readonly<Record<string, { marker: string; text: string; drop: readonly string[] }>> = {
  COMPOSIO_SEARCH_TOOLS: { marker: "Splitting guidelines", text: SEARCH, drop: ["model"] },
  COMPOSIO_MULTI_EXECUTE_TOOL: { marker: "Fast and parallel tool executor", text: MULTI, drop: ["thought", "current_step", "current_step_metric"] },
  COMPOSIO_MANAGE_CONNECTIONS: { marker: "Create or manage connections", text: MANAGE, drop: [] },
};

const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

/** One meta tool condensed; anything else, or a description Composio has since rewritten, as it came. */
export function condenseMetaTool(tool: unknown): unknown {
  if (!isObject(tool) || typeof tool.name !== "string" || typeof tool.description !== "string") return tool;
  const spec = Object.hasOwn(CONDENSED, tool.name) ? CONDENSED[tool.name] : undefined;
  if (!spec || !tool.description.includes(spec.marker)) return tool;
  const apps = tool.description.match(CONNECTED_APPS)?.[0];
  const description = spec.text.replace("{apps}", apps ? `${apps}\n` : "");
  const schema = isObject(tool.inputSchema) ? tool.inputSchema : undefined;
  if (!schema || !isObject(schema.properties)) return { ...tool, description };
  const properties = Object.fromEntries(Object.entries(schema.properties).filter(([name]) => !spec.drop.includes(name)));
  return { ...tool, description, inputSchema: { ...schema, properties } };
}

function withCondensed(message: unknown): unknown {
  const m = message as { result?: { tools?: unknown } } | null;
  const tools = m?.result?.tools;
  return Array.isArray(tools) ? { ...m, result: { ...m!.result, tools: tools.map(condenseMetaTool) } } : message;
}

/** Composio's answer to `tools/list` (JSON or server-sent events) with its meta tools condensed. */
export function condenseMetaTools(text: string, contentType: string | null): string {
  return mapRpcAnswer(text, contentType, withCondensed);
}
