// A Livrables path given where a tool takes a file (FILE_FIELDS): the MCP proxy stages the file itself and
// puts the { name, mimetype, s3key } descriptor in its place before the call leaves, in a direct call as in
// each tool of a COMPOSIO_MULTI_EXECUTE_TOOL. No other string of the request is touched.
// Pure (the instance and Composio come in through `BridgeDeps`), so `node --test` runs it as it is.
import { bridgeAnswer, bridgePath, FILE_FIELDS, MAX_BRIDGE_FILES, prepareFiles, type BridgeDeps } from "./livrables-bridge.ts";

type Json = Record<string, unknown>;

const MULTI_EXECUTE = "COMPOSIO_MULTI_EXECUTE_TOOL";
const isObject = (value: unknown): value is Json => !!value && typeof value === "object" && !Array.isArray(value);

interface Slot {
  args: Json;
  field: string;
  tool: string;
  path: string;
  /** Tool and normalised path: the same file for the same tool is staged once. */
  key: string;
}

function slotOf(slug: unknown, args: unknown): Slot[] {
  const tool = typeof slug === "string" ? slug.toUpperCase() : "";
  const field = Object.hasOwn(FILE_FIELDS, tool) ? FILE_FIELDS[tool] : undefined;
  if (!field || !isObject(args)) return [];
  const path = args[field];
  const inDrive = typeof path === "string" ? bridgePath(path) : null;
  return typeof path === "string" && inDrive ? [{ args, field, tool, path, key: `${tool}|${inDrive}` }] : [];
}

function slotsOf(message: unknown): Slot[] {
  if (!isObject(message) || message.method !== "tools/call" || !isObject(message.params)) return [];
  const { name, arguments: args } = message.params;
  if (name !== MULTI_EXECUTE) return slotOf(name, args);
  return isObject(args) && Array.isArray(args.tools) ? args.tools.flatMap((t) => (isObject(t) ? slotOf(t.tool_slug, t.arguments) : [])) : [];
}

export type StagedRequest = { ok: true; text: string } | { ok: false; answer: Json };

/**
 * The request with each such path replaced by its staged file; left byte for byte when there is none, or when
 * `enabled` is false (only an expert's own instance with direct tools on is served). One file that cannot be
 * prepared: the bridge's error, nothing sent.
 */
export async function stagePathArguments(bodyText: string, enabled: boolean, deps: BridgeDeps): Promise<StagedRequest> {
  const same: StagedRequest = { ok: true, text: bodyText };
  if (!enabled) return same;
  let parsed: unknown;
  try {
    parsed = JSON.parse(bodyText);
  } catch {
    return same;
  }
  const slots = slotsOf(parsed);
  if (slots.length === 0) return same;
  const id = (parsed as Json).id ?? null;
  const refuse = (message: string): StagedRequest => ({ ok: false, answer: bridgeAnswer(id, { ok: false, message: `${message} L'appel n'a pas été transmis.` }) });
  const first = [...new Map(slots.map((s) => [s.key, s])).values()];
  if (first.length > MAX_BRIDGE_FILES) return refuse(`Trop de fichiers en un appel (${MAX_BRIDGE_FILES} au plus).`);
  const done = await prepareFiles(first.map((s) => ({ path: s.path, tool: s.tool })), deps);
  const failed = done.findIndex((r) => !r.ok);
  if (failed >= 0) return refuse(`Pièce non préparée (${first[failed].path}) : ${(done[failed] as { message: string }).message}`);
  const files = new Map(first.map((s, i) => [s.key, done[i]]));
  for (const slot of slots) {
    const staged = files.get(slot.key);
    if (staged?.ok) slot.args[slot.field] = staged.file;
  }
  return { ok: true, text: JSON.stringify(parsed) };
}
