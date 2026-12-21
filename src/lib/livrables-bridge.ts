// The bridge between an expert's Livrables and its apps (Drive, Gmail…). Composio's file inputs
// (Drive's `file_to_upload`, Gmail's `attachment`…) take no local path: only a file already staged
// in Composio's storage, given as { name, mimetype, s3key }. The instance's disk is out of
// Composio's reach, so the MCP proxy (src/app/api/composio-mcp/route.ts) reads the file from the
// instance's drive and stages it: through one tool of its own on the expert's `apps` server, or by
// itself when a tool of FILE_FIELDS is given the path (src/lib/livrables-paths.ts).
// Pure and without imports, so `node --test` runs it as it is.

export const BRIDGE_TOOL = "YELEMA_PREPARER_FICHIER";

// Gmail's own ceiling for an attachment; Drive takes more, but a heavier file is not a deliverable.
export const MAX_BRIDGE_BYTES = 25 * 1024 * 1024;
export const MAX_BRIDGE_TOTAL_BYTES = 50 * 1024 * 1024;
export const MAX_BRIDGE_FILES = 10;
const BRIDGE_PARALLEL = 3;

/** The tools that take a Livrables path as it is, and the argument that holds the file. */
export const FILE_FIELDS: Readonly<Record<string, string>> = {
  GOOGLEDRIVE_UPLOAD_FILE: "file_to_upload",
  GMAIL_SEND_EMAIL: "attachment",
  GMAIL_CREATE_EMAIL_DRAFT: "attachment",
};

const BRIDGE_INTRO = "Rend un ou plusieurs fichiers de tes Livrables (PDF, image, tableur…) utilisables par un outil d'application qui demande un fichier";
const BRIDGE_USE =
  "La réponse est un objet { name, mimetype, s3key } (une liste « fichiers » avec « chemins ») : passe-le tel quel dans le champ fichier de cet outil, sans le modifier. " +
  "Les règles d'envoi ne changent pas : un e-mail vers l'extérieur attend toujours l'accord d'un humain.";
const BRIDGE_DESCRIPTION =
  `${BRIDGE_INTRO} : Google Drive (GOOGLEDRIVE_UPLOAD_FILE, champ file_to_upload), Gmail (GMAIL_SEND_EMAIL ou GMAIL_CREATE_EMAIL_DRAFT, champ attachment), etc. ` +
  "Donne le nom exact de l'outil qui va le recevoir et le chemin (~/Livrables/<ton prénom>/…), ou plusieurs chemins d'un coup dans « chemins ». " +
  `${BRIDGE_USE} Un chemin local passé directement à ces outils est toujours refusé : passe d'abord par ici.`;
// Served only where the proxy stages a path given to a tool of FILE_FIELDS (direct tools on).
const BRIDGE_DESCRIPTION_DIRECT =
  `${BRIDGE_INTRO}. Inutile pour GOOGLEDRIVE_UPLOAD_FILE, GMAIL_SEND_EMAIL et GMAIL_CREATE_EMAIL_DRAFT : donne-leur directement le chemin. ` +
  "Sinon : nom exact de l'outil et chemin (~/Livrables/<ton prénom>/…), ou plusieurs dans « chemins » ; la réponse { name, mimetype, s3key } va telle quelle dans son champ fichier. " +
  "Un e-mail vers l'extérieur attend toujours l'accord d'un humain.";

export const BRIDGE_TOOL_DEFINITION = {
  name: BRIDGE_TOOL,
  title: "Préparer des fichiers de mes Livrables",
  description: BRIDGE_DESCRIPTION,
  inputSchema: {
    type: "object",
    properties: {
      chemin: { type: "string", description: "Chemin du fichier dans tes Livrables, par exemple ~/Livrables/Kouassi/Devis/devis.pdf" },
      chemins: {
        type: "array",
        items: { type: "string" },
        minItems: 1,
        maxItems: MAX_BRIDGE_FILES,
        description: "Plusieurs fichiers en un seul appel, à la place de « chemin » : 1 à 10 chemins, 25 Mo par fichier, 50 Mo au total. Réponse : { fichiers: [{ chemin, ok, name, mimetype, s3key }] }.",
      },
      outil: { type: "string", description: "Nom exact de l'outil qui recevra le fichier, par exemple GOOGLEDRIVE_UPLOAD_FILE ou OUTLOOK_SEND_EMAIL" },
    },
    required: ["outil"],
    additionalProperties: false,
  },
} as const;

const DRIVE_ROOT = "~/Livrables";
const TOOL_SLUG = /^[A-Z][A-Z0-9]*(_[A-Z0-9]+)+$/;

/** The drive path the files API takes (`~/Livrables/…`), from what an expert writes; null when it is outside the drive. */
export function bridgePath(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let path = raw.trim().replace(/\/+/g, "/");
  if (path.startsWith("/home/node/Livrables/")) path = `${DRIVE_ROOT}/${path.slice("/home/node/Livrables/".length)}`;
  else if (path.startsWith("Livrables/")) path = `~/${path}`;
  if (!path.startsWith(`${DRIVE_ROOT}/`)) return null;
  const parts = path.split("/");
  // A folder is not a file, and a path that climbs out of the drive reaches the instance's keys.
  if (parts.some((p) => p === ".." || p === ".") || !parts[parts.length - 1]) return null;
  return path;
}

/** The tool slug, upper-cased; null when it does not look like one (`TOOLKIT_ACTION`). */
export function bridgeToolSlug(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const slug = raw.trim().toUpperCase();
  return TOOL_SLUG.test(slug) && slug.length <= 128 ? slug : null;
}

/** The toolkit a tool belongs to, as Composio names it: GOOGLEDRIVE_UPLOAD_FILE → googledrive. */
export function toolkitOf(slug: string): string {
  return slug.split("_")[0].toLowerCase();
}

export function fileNameOf(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

const TYPES: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
  txt: "text/plain",
  md: "text/markdown",
  csv: "text/csv",
  html: "text/html",
  json: "application/json",
  zip: "application/zip",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  mp3: "audio/mpeg",
  mp4: "video/mp4",
};

/** The file's type: from its extension first (the files API may answer a generic type), then the header. */
export function mimeOf(name: string, header: string | null): string {
  const ext = name.includes(".") ? name.slice(name.lastIndexOf(".") + 1).toLowerCase() : "";
  if (TYPES[ext]) return TYPES[ext];
  const fromHeader = (header ?? "").split(";")[0].trim().toLowerCase();
  return fromHeader || "application/octet-stream";
}

type Rpc = { jsonrpc?: unknown; id?: unknown; method?: unknown; params?: { name?: unknown; arguments?: unknown } };

/** The request's single JSON-RPC message, when it calls the bridge tool. A batch is left to Composio. */
export function bridgeCall(bodyText: string): { id: unknown; args: Record<string, unknown> } | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(bodyText);
  } catch {
    return null;
  }
  const m = parsed as Rpc | null;
  if (!m || Array.isArray(m) || m.method !== "tools/call" || m.params?.name !== BRIDGE_TOOL) return null;
  const args = m.params?.arguments;
  return { id: m.id ?? null, args: args && typeof args === "object" && !Array.isArray(args) ? (args as Record<string, unknown>) : {} };
}

/** True when the request is a single `tools/list`: its answer gets the bridge tool. */
export function isToolsList(bodyText: string): boolean {
  try {
    const m = JSON.parse(bodyText) as Rpc | null;
    return !!m && !Array.isArray(m) && m.method === "tools/list";
  } catch {
    return false;
  }
}

export interface BridgeFile {
  name: string;
  mimetype: string;
  s3key: string;
}

export type Prepared = { ok: true; file: BridgeFile } | { ok: false; message: string };

/** The JSON-RPC answer of a bridge call: the descriptor as text, or an error the expert can read and act on. */
export function bridgeAnswer(id: unknown, outcome: Prepared) {
  const text = outcome.ok ? JSON.stringify(outcome.file) : outcome.message;
  return {
    jsonrpc: "2.0",
    id,
    result: {
      content: [{ type: "text", text }],
      ...(outcome.ok ? { structuredContent: outcome.file } : {}),
      isError: !outcome.ok,
    },
  };
}

/** A file of the drive as the files API answers it, its bytes not read yet. */
export interface BridgeSource {
  status: number;
  /** The declared size (content-length), null when the files API gives none. */
  size: number | null;
  type: string | null;
  bytes: () => Promise<Uint8Array<ArrayBuffer>>;
}

export interface BridgeDeps {
  /** Reads one file of the instance's drive; the path has passed `bridgePath`. */
  open: (path: string) => Promise<BridgeSource>;
  /** Puts the bytes in Composio's storage for that tool. */
  stage: (bytes: Uint8Array<ArrayBuffer>, name: string, mimetype: string, tool: string) => Promise<BridgeFile>;
  warn?: (what: string) => void;
}

export interface BridgeItem {
  path: unknown;
  tool: string;
}

const PATH_REFUSED = "Chemin refusé : donne le chemin d'un fichier de tes Livrables, par exemple ~/Livrables/<ton prénom>/devis.pdf.";
const TOOL_MISSING = "Donne le nom exact de l'outil qui recevra le fichier, par exemple GOOGLEDRIVE_UPLOAD_FILE ou GMAIL_SEND_EMAIL.";
const TOO_BIG = "Ce fichier dépasse 25 Mo : trop lourd pour être joint. Dépose un lien vers un document Google à la place.";
const TOTAL_TOO_BIG = "Le total des fichiers de cet appel dépasse 50 Mo : prépare ce fichier dans un autre appel.";
const PATHS_REFUSED = "Donne de 1 à 10 chemins de fichiers de tes Livrables dans « chemins ».";
const no = (message: string): Prepared => ({ ok: false, message });

async function prepareOne(item: BridgeItem, deps: BridgeDeps, budget: { left: number }): Promise<Prepared> {
  const path = bridgePath(item.path);
  if (!path) return no(PATH_REFUSED);
  let taken = 0;
  const take = (bytes: number): boolean => {
    if (bytes > budget.left) return false;
    budget.left -= bytes;
    taken += bytes;
    return true;
  };
  const attempt = async (): Promise<Prepared> => {
    const source = await deps.open(path);
    if (source.status === 404) return no(`Fichier introuvable : ${path}. Liste le dossier pour avoir le nom exact, puis réessaie.`);
    if (source.status < 200 || source.status > 299) {
      deps.warn?.(`bridge read ${source.status}`);
      return no("Le fichier n'a pas pu être lu dans tes Livrables. Réessaie dans un instant.");
    }
    // Both ceilings are checked on the declared size first: a file over them is never read.
    const declared = source.size ?? 0;
    if (declared > MAX_BRIDGE_BYTES) return no(TOO_BIG);
    if (!take(declared)) return no(TOTAL_TOO_BIG);
    const bytes = await source.bytes();
    if (bytes.byteLength > MAX_BRIDGE_BYTES) return no(TOO_BIG);
    if (!take(bytes.byteLength - taken)) return no(TOTAL_TOO_BIG);
    if (bytes.byteLength === 0) return no(`Le fichier ${path} est vide.`);
    const name = fileNameOf(path);
    return { ok: true, file: await deps.stage(bytes, name, mimeOf(name, source.type), item.tool) };
  };
  const out = await attempt().catch((e: unknown) => {
    deps.warn?.(`bridge failed: ${e instanceof Error ? e.message : String(e)}`);
    return no("Le fichier n'a pas pu être préparé pour l'outil. Réessaie dans un instant.");
  });
  // A file that did not make it gives its share of the total back.
  if (!out.ok) budget.left += taken;
  return out;
}

/** Each file staged for its tool, three at a time, in the order given; one failure never costs the others. */
export async function prepareFiles(items: readonly BridgeItem[], deps: BridgeDeps): Promise<Prepared[]> {
  const budget = { left: MAX_BRIDGE_TOTAL_BYTES };
  const out: Prepared[] = new Array<Prepared>(items.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < items.length) {
      const i = next++;
      out[i] = await prepareOne(items[i], deps, budget);
    }
  };
  await Promise.all(Array.from({ length: Math.min(BRIDGE_PARALLEL, items.length) }, worker));
  return out;
}

type BridgeListed = { chemin: string; ok: true; name: string; mimetype: string; s3key: string } | { chemin: string; ok: false; message: string };

/** The paths of a `chemins` call (with `chemin` first when both are given), null unless 1 to 10 strings. */
function listedPaths(args: Record<string, unknown>): string[] | null {
  if (!Array.isArray(args.chemins) || !args.chemins.every((p): p is string => typeof p === "string")) return null;
  const paths = [...new Set([...(typeof args.chemin === "string" ? [args.chemin] : []), ...args.chemins])];
  return paths.length >= 1 && paths.length <= MAX_BRIDGE_FILES ? paths : null;
}

/** Answers one call of the bridge tool: the descriptor for `chemin`, a list for `chemins` (an error only when every file failed). */
export async function runBridgeCall(args: Record<string, unknown>, id: unknown, deps: BridgeDeps) {
  const tool = bridgeToolSlug(args.outil);
  if (args.chemins === undefined || args.chemins === null) {
    if (!bridgePath(args.chemin)) return bridgeAnswer(id, no(PATH_REFUSED));
    if (!tool) return bridgeAnswer(id, no(TOOL_MISSING));
    return bridgeAnswer(id, (await prepareFiles([{ path: args.chemin, tool }], deps))[0]);
  }
  const paths = listedPaths(args);
  if (!paths) return bridgeAnswer(id, no(PATHS_REFUSED));
  if (!tool) return bridgeAnswer(id, no(TOOL_MISSING));
  const done = await prepareFiles(paths.map((path) => ({ path, tool })), deps);
  const fichiers: BridgeListed[] = done.map((r, i) => (r.ok ? { chemin: paths[i], ok: true, ...r.file } : { chemin: paths[i], ok: false, message: r.message }));
  return {
    jsonrpc: "2.0",
    id,
    result: { content: [{ type: "text", text: JSON.stringify({ fichiers }) }], structuredContent: { fichiers }, isError: fichiers.every((f) => !f.ok) },
  };
}

function withTool(message: unknown, direct: boolean): unknown {
  const m = message as { result?: { tools?: unknown } } | null;
  const tools = m?.result?.tools;
  if (!Array.isArray(tools)) return message;
  if (tools.some((t) => (t as { name?: unknown })?.name === BRIDGE_TOOL)) return message;
  return { ...m, result: { ...m!.result, tools: [...tools, direct ? { ...BRIDGE_TOOL_DEFINITION, description: BRIDGE_DESCRIPTION_DIRECT } : BRIDGE_TOOL_DEFINITION] } };
}

/** An MCP answer with each JSON-RPC message mapped: JSON or server-sent events (`data: {…}`); what does not parse is kept as is. */
export function mapRpcAnswer(text: string, contentType: string | null, map: (message: unknown) => unknown): string {
  if ((contentType ?? "").includes("text/event-stream")) {
    return text
      .split("\n")
      .map((line) => {
        if (!line.startsWith("data:")) return line;
        try {
          return `data: ${JSON.stringify(map(JSON.parse(line.slice(5))))}`;
        } catch {
          return line;
        }
      })
      .join("\n");
  }
  try {
    return JSON.stringify(map(JSON.parse(text)));
  } catch {
    return text;
  }
}

/** Composio's answer to `tools/list` with the bridge tool added; `direct`: the instance's file tools take a path themselves. */
export function addBridgeTool(text: string, contentType: string | null, direct = false): string {
  return mapRpcAnswer(text, contentType, (message) => withTool(message, direct));
}
