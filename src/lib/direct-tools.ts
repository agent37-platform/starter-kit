// Direct app tools on the experts' `apps` server: for each app the member has connected, its everyday
// actions are listed under their real Composio slug with a trimmed input schema, and a call to one is run
// by the MCP proxy (src/app/api/composio-mcp/route.ts) instead of going through Composio's meta tools.
// Served only to instances whose image guards direct calls (directToolsEnabled).
// Pure (Composio comes in through `DirectToolsDeps`), so `node --test` runs it as it is.
import { FILE_FIELDS, mapRpcAnswer, toolkitOf } from "./livrables-bridge.ts";
import { memo } from "./memo.ts";

type Json = Record<string, unknown>;

/** Everyday reads per toolkit, under their real slug; a write goes through COMPOSIO_SEARCH_TOOLS (≈ 15 000 car. saved on
 * every call, writes were rare and wait for the person's approval anyway). Under the ceiling the last of a list goes first. */
export const DIRECT_CATALOGUE: Readonly<Record<string, readonly string[]>> = {
  gmail: ["GMAIL_FETCH_EMAILS", "GMAIL_FETCH_MESSAGE_BY_MESSAGE_ID"],
  googlecalendar: ["GOOGLECALENDAR_EVENTS_LIST"],
  googledrive: ["GOOGLEDRIVE_FIND_FILE", "GOOGLEDRIVE_DOWNLOAD_FILE"],
  googlesheets: ["GOOGLESHEETS_BATCH_GET"],
  outlook: ["OUTLOOK_LIST_MESSAGES"],
  notion: ["NOTION_SEARCH_NOTION_PAGE", "NOTION_QUERY_DATABASE_WITH_FILTER"],
  slack: ["SLACK_LIST_CHANNELS"],
};

const CATALOGUED: ReadonlySet<string> = new Set(Object.values(DIRECT_CATALOGUE).flat());

/** Every catalogued slug: true for a pure read, the only tools marked `readOnlyHint` (the expert runs those in parallel). */
export const DIRECT_READS: Readonly<Record<string, boolean>> = {
  GMAIL_FETCH_EMAILS: true,
  GMAIL_FETCH_MESSAGE_BY_MESSAGE_ID: true,
  GOOGLECALENDAR_EVENTS_LIST: true,
  GOOGLEDRIVE_FIND_FILE: true,
  GOOGLEDRIVE_DOWNLOAD_FILE: true,
  GOOGLESHEETS_BATCH_GET: true,
  OUTLOOK_LIST_MESSAGES: true,
  NOTION_SEARCH_NOTION_PAGE: true,
  NOTION_QUERY_DATABASE_WITH_FILTER: true,
  SLACK_LIST_CHANNELS: true,
};

/** Ceiling of the schemas added to one member's tool list (≈ 8 000 tokens): the reads of Gmail, Agenda, Drive, Sheets and Notion whole. */
export const MAX_DIRECT_SCHEMA_CHARS = 20_000;
const MAX_TOOL_CHARS = 3_000;
const MAX_TOOL_DESCRIPTION = 300;
const MAX_PROPERTY_DESCRIPTION = 90;
const MAX_DEFAULT_CHARS = 40;
const MAX_DEPTH = 8;

export const SEARCH_TOOL = "COMPOSIO_SEARCH_TOOLS";
const SEARCH_NOTE = "ONLY for an action that is NOT already in your tool list: a listed app tool (GMAIL_FETCH_EMAILS…) is called directly, without searching first. ";
const ACCOUNT_PROPERTY = { type: "string", description: "Facultatif. Alias ou identifiant du compte connecté à utiliser quand l'appli en a plusieurs ; sans lui, le compte par défaut." } as const;
const MORE_PARAMETERS = " Other optional parameters: COMPOSIO_GET_TOOL_SCHEMAS.";
const PATH_NOTE = "Accepte directement le chemin d'un fichier de tes Livrables (~/Livrables/…).";

export interface RawTool {
  slug: string;
  description?: string;
  inputParameters?: Json;
}

export interface DirectTool {
  name: string;
  description: string;
  inputSchema: Json;
  annotations?: { readOnlyHint: true };
}

export interface DirectAccount {
  id: string;
  toolkit: string;
  alias: string | null;
}

/** The deployment's flag is "on". */
export function directToolsEnabled(flag: string | undefined): boolean {
  return flag?.trim().toLowerCase() === "on";
}

const READ_VERBS = new Set(["GET", "LIST", "FETCH", "SEARCH", "FIND", "RETRIEVE", "READ", "DOWNLOAD", "EXPORT", "QUERY", "CHECK", "COUNT", "LOOKUP", "VIEW"]);
const WRITE_VERBS = new Set(["CREATE", "UPDATE", "DELETE", "SEND", "ADD", "REMOVE", "SET", "INSERT", "POST", "PUT", "PATCH", "REPLY", "UPLOAD", "MOVE", "COPY", "SHARE", "TRASH", "ARCHIVE", "MODIFY", "APPEND", "CLEAR", "FORWARD", "INVITE", "MERGE", "RENAME"]);

/** True when the slug names a read and no write (GOOGLESHEETS_BATCH_GET, not NOTION_CREATE_LIST). */
export function isReadSlug(slug: string): boolean {
  const words = slug.split("_").slice(1);
  return words.some((w) => READ_VERBS.has(w)) && !words.some((w) => WRITE_VERBS.has(w));
}

/** The table for a catalogued slug; the verbs only for one outside it. */
export function isReadOnly(slug: string): boolean {
  return Object.hasOwn(DIRECT_READS, slug) ? DIRECT_READS[slug] : isReadSlug(slug);
}

function cut(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length <= max ? flat : `${flat.slice(0, max - 1).trimEnd()}…`;
}

const isObject = (value: unknown): value is Json => !!value && typeof value === "object" && !Array.isArray(value);
const SCHEMA_MAPS = new Set(["properties", "$defs", "definitions", "patternProperties"]);
const SCHEMA_LISTS = new Set(["anyOf", "oneOf", "allOf", "prefixItems"]);
const SCHEMA_NODES = new Set(["items", "additionalProperties", "not"]);

function shortDefault(value: unknown): boolean {
  return value === null || typeof value === "number" || typeof value === "boolean" || (typeof value === "string" && value.length <= MAX_DEFAULT_CHARS);
}

// A schema node without its titles, examples and long defaults, its descriptions cut; no property is dropped here.
function slimNode(node: unknown, depth = 0): unknown {
  if (!isObject(node) || depth > MAX_DEPTH) return node;
  const out: Json = {};
  for (const [key, value] of Object.entries(node)) {
    if (key === "title" || key === "examples" || key === "example") continue;
    if (key === "description") {
      if (typeof value === "string" && value.trim()) out[key] = cut(value, MAX_PROPERTY_DESCRIPTION);
    } else if (key === "default") {
      if (shortDefault(value)) out[key] = value;
    } else if (SCHEMA_MAPS.has(key) && isObject(value)) {
      out[key] = Object.fromEntries(Object.entries(value).map(([name, child]) => [name, slimNode(child, depth + 1)]));
    } else if (SCHEMA_LISTS.has(key) && Array.isArray(value)) {
      out[key] = value.map((child) => slimNode(child, depth + 1));
    } else if (SCHEMA_NODES.has(key)) {
      out[key] = slimNode(value, depth + 1);
    } else out[key] = value;
  }
  return out;
}

const takesString = (node: unknown): boolean => isObject(node) && (node.type === "string" || (Array.isArray(node.type) && node.type.includes("string")));

// A file argument as served: said to take a Livrables path, and widened so that the expert's MCP client lets a string through.
function acceptPath(node: unknown): Json {
  const prop = isObject(node) ? node : {};
  const description = `${PATH_NOTE} ${typeof prop.description === "string" ? prop.description : ""}`.trim();
  const union = ["anyOf", "oneOf"].find((key) => Array.isArray(prop[key]));
  if (union) {
    const options = prop[union] as unknown[];
    return { ...prop, description, [union]: options.some(takesString) ? options : [...options, { type: "string" }] };
  }
  if (takesString(prop) || prop.type === undefined) return { ...prop, description };
  const { description: _description, ...shape } = prop;
  return { description, anyOf: [shape, { type: "string" }] };
}

/** The tool as the expert sees it; null for one that already takes an `account` argument of its own. */
export function slimTool(raw: RawTool): DirectTool | null {
  const schema = slimNode(raw.inputParameters ?? {}) as Json;
  const properties: Json = isObject(schema.properties) ? { ...schema.properties } : {};
  if ("account" in properties) return null;
  const fileField = Object.hasOwn(FILE_FIELDS, raw.slug) ? FILE_FIELDS[raw.slug] : undefined;
  if (fileField && fileField in properties) properties[fileField] = acceptPath(properties[fileField]);
  const required = Array.isArray(schema.required) ? schema.required.filter((name): name is string => typeof name === "string") : [];
  const { description: _description, ...rest } = schema;
  const build = (more: boolean): DirectTool => ({
    name: raw.slug,
    description: cut(raw.description ?? raw.slug, MAX_TOOL_DESCRIPTION) + (more ? MORE_PARAMETERS : ""),
    inputSchema: { ...rest, type: "object", properties: { ...properties, account: ACCOUNT_PROPERTY } },
    ...(isReadOnly(raw.slug) ? { annotations: { readOnlyHint: true as const } } : {}),
  });
  // Too heavy: optional properties go, last first; a required one and the file argument never do.
  const kept = new Set(required);
  const optional = Object.keys(properties).filter((name) => !kept.has(name) && name !== fileField);
  let tool = build(false);
  while (JSON.stringify(tool).length > MAX_TOOL_CHARS && optional.length > 0) {
    delete properties[optional.pop() as string];
    tool = build(true);
  }
  return tool;
}

/** The member's direct tools: connected apps served in turn, in catalogue order, under the ceiling. */
export function pickDirectTools(byToolkit: ReadonlyMap<string, readonly DirectTool[]>, connected: ReadonlySet<string>, cap: number = MAX_DIRECT_SCHEMA_CHARS): DirectTool[] {
  const lanes = Object.keys(DIRECT_CATALOGUE).filter((toolkit) => connected.has(toolkit)).map((toolkit) => byToolkit.get(toolkit) ?? []);
  const kept: DirectTool[][] = lanes.map(() => []);
  let used = 0;
  for (let rank = 0; lanes.some((lane) => rank < lane.length); rank++) {
    lanes.forEach((lane, i) => {
      const tool = lane[rank];
      const size = tool ? JSON.stringify(tool).length : 0;
      if (!tool || used + size > cap) return;
      used += size;
      kept[i].push(tool);
    });
  }
  return kept.flat();
}

export interface DirectToolsDeps {
  /** Composio's raw tools for these slugs. */
  loadTools: (slugs: readonly string[]) => Promise<RawTool[]>;
  /** The member's working connected accounts. */
  listAccounts: (userId: string) => Promise<DirectAccount[]>;
  now?: () => number;
}

export interface MemberDirectTools {
  tools: DirectTool[];
  accounts: DirectAccount[];
}

export interface DirectTools {
  /** Never throws: without the accounts or the schemas, no direct tools. */
  of: (userId: string) => Promise<MemberDirectTools>;
}

export function directTools(deps: DirectToolsDeps): DirectTools {
  const schemas = memo<DirectTool[]>({ ttlMs: 12 * 60 * 60_000, staleOnErrorMs: 7 * 24 * 60 * 60_000, maxEntries: 100, maxFlightMs: 20_000, now: deps.now });
  const accounts = memo<DirectAccount[]>({ ttlMs: 60_000, staleOnErrorMs: 10 * 60_000, maxEntries: 2000, maxFlightMs: 15_000, now: deps.now });

  async function loadToolkit(toolkit: string): Promise<DirectTool[]> {
    const slugs = DIRECT_CATALOGUE[toolkit];
    // One unknown slug must not cost the toolkit its other tools: asked one by one then.
    const raw = await deps.loadTools(slugs).catch(async () => {
      const each = await Promise.allSettled(slugs.map((slug) => deps.loadTools([slug])));
      if (each.every((r) => r.status === "rejected")) throw new Error(`no schema for ${toolkit}`);
      return each.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
    });
    const bySlug = new Map(raw.map((tool) => [tool.slug, tool]));
    return slugs.flatMap((slug) => {
      const found = bySlug.get(slug);
      return (found && slimTool(found)) || [];
    });
  }

  return {
    async of(userId) {
      try {
        const own = await accounts.get(userId, () => deps.listAccounts(userId));
        const connected = new Set(own.map((a) => a.toolkit));
        const toolkits = Object.keys(DIRECT_CATALOGUE).filter((toolkit) => connected.has(toolkit));
        const lanes = await Promise.all(toolkits.map((toolkit) => schemas.get(toolkit, () => loadToolkit(toolkit)).catch(() => [])));
        return { tools: pickDirectTools(new Map(toolkits.map((toolkit, i) => [toolkit, lanes[i]])), connected), accounts: own };
      } catch {
        return { tools: [], accounts: [] };
      }
    },
  };
}

type Rpc = { id?: unknown; method?: unknown; params?: { name?: unknown; arguments?: unknown } };

export interface DirectCall {
  id: unknown;
  name: string;
  args: Record<string, unknown>;
}

/** The request's single `tools/call` of a catalogued slug. A batch, or any other tool, is left to Composio. */
export function directCall(bodyText: string): DirectCall | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(bodyText);
  } catch {
    return null;
  }
  const m = parsed as Rpc | null;
  const name = m?.params?.name;
  if (!m || Array.isArray(m) || m.method !== "tools/call" || typeof name !== "string" || !CATALOGUED.has(name)) return null;
  const args = m.params?.arguments;
  return { id: m.id ?? null, name, args: isObject(args) ? args : {} };
}

function withDirectTools(message: unknown, direct: readonly DirectTool[]): unknown {
  const m = message as { result?: { tools?: unknown } } | null;
  const tools = m?.result?.tools;
  if (!Array.isArray(tools) || direct.length === 0) return message;
  const names = new Set(tools.map((t) => (t as { name?: unknown } | null)?.name));
  const listed = tools.map((t) => {
    const tool = t as { name?: unknown; description?: unknown } | null;
    if (tool?.name !== SEARCH_TOOL || typeof tool.description !== "string" || tool.description.startsWith(SEARCH_NOTE)) return t;
    return { ...tool, description: SEARCH_NOTE + tool.description };
  });
  return { ...m, result: { ...m!.result, tools: [...listed, ...direct.filter((t) => !names.has(t.name))] } };
}

/** Composio's answer to `tools/list` (JSON or server-sent events) with the direct tools added and the search tool demoted. */
export function addDirectTools(text: string, contentType: string | null, direct: readonly DirectTool[]): string {
  return direct.length === 0 ? text : mapRpcAnswer(text, contentType, (message) => withDirectTools(message, direct));
}

export type AccountChoice = { ok: true; account?: string } | { ok: false; message: string };

/** The account a call names, among the member's own for that app (by id or alias); none named: the session's default. */
export function chooseAccount(slug: string, wanted: unknown, accounts: readonly DirectAccount[]): AccountChoice {
  if (wanted === undefined || wanted === null || wanted === "") return { ok: true };
  const toolkit = toolkitOf(slug);
  const own = accounts.filter((a) => a.toolkit === toolkit);
  const name = typeof wanted === "string" ? wanted.trim() : "";
  const match = name ? (own.find((a) => a.id === name) ?? own.find((a) => a.alias?.toLowerCase() === name.toLowerCase())) : undefined;
  if (match) return { ok: true, account: match.id };
  const known = own.map((a) => a.alias ?? a.id).join(", ") || "aucun";
  return { ok: false, message: `Compte inconnu pour ${toolkit}. Comptes connectés : ${known}. Sans « account », le compte par défaut est utilisé.` };
}

export interface DirectRun {
  data: unknown;
  error: string | null;
}

const ARGUMENT_ERROR = /\b(invalid|missing|required|validation|argument|parameter|unknown field|unrecognized|must be|expected|schema|not allowed|bad request)\b/i;

function failed(run: DirectRun): boolean {
  return !!run.error || (isObject(run.data) && run.data.successful === false);
}

function errorText(run: DirectRun): string {
  if (run.error) return run.error;
  const inner = isObject(run.data) ? run.data.error : null;
  return typeof inner === "string" && inner ? inner : "The tool failed without a message.";
}

function answer(id: unknown, payload: Json, isError: boolean): Json {
  return { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify(payload) }], isError } };
}

function refusal(id: unknown, error: string, tool?: DirectTool, data: unknown = null): Json {
  const fix = tool ? { input_schema: tool.inputSchema, hint: "Corrige les arguments d'après input_schema puis rappelle cet outil : inutile d'appeler COMPOSIO_GET_TOOL_SCHEMAS." } : {};
  return answer(id, { successful: false, error, data, ...fix }, true);
}

export interface DirectOutcome {
  /** The JSON-RPC answer of the `tools/call`. */
  answer: Json;
  /** False when nothing reached Composio (unknown account, missing argument): nothing to declare. */
  executed: boolean;
  httpStatus: number;
}

/** Runs one direct call for its member; an argument error comes back with the tool's input schema. */
export async function runDirectCall(
  call: DirectCall,
  tool: DirectTool,
  accounts: readonly DirectAccount[],
  execute: (slug: string, args: Record<string, unknown>, account: string | undefined) => Promise<DirectRun>
): Promise<DirectOutcome> {
  const { account: wanted, ...args } = call.args;
  const choice = chooseAccount(call.name, wanted, accounts);
  if (!choice.ok) return { answer: refusal(call.id, choice.message), executed: false, httpStatus: 200 };
  const required = Array.isArray(tool.inputSchema.required) ? (tool.inputSchema.required as unknown[]) : [];
  const missing = required.filter((name): name is string => typeof name === "string" && args[name] === undefined);
  if (missing.length > 0) return { answer: refusal(call.id, `Missing required argument(s): ${missing.join(", ")}.`, tool), executed: false, httpStatus: 200 };
  let run: DirectRun;
  try {
    run = await execute(call.name, args, choice.account);
  } catch (e) {
    const late = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError" || /cancel|abort|timeout/i.test(e.message));
    const message = late ? "L'outil n'a pas répondu à temps. Vérifie s'il a abouti avant de le relancer." : "L'outil n'a pas pu être exécuté. Réessaie dans un instant.";
    return { answer: refusal(call.id, message), executed: true, httpStatus: late ? 504 : 502 };
  }
  if (!failed(run)) return { answer: answer(call.id, { successful: true, error: null, data: run.data }, false), executed: true, httpStatus: 200 };
  const error = errorText(run);
  return { answer: refusal(call.id, error, ARGUMENT_ERROR.test(error) ? tool : undefined, run.data), executed: true, httpStatus: 200 };
}
