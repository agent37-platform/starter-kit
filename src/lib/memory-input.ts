// What a member hands the company memory, made plain before it is sent (Leslie, 02/12): several sites at once
// (pasted list, CSV or Excel file), the same link or document never twice, and the back office's raw errors
// (« Honcho POST /messages → HTTP 402 … », « Headers Overflow Error ») said in French.
import type { MemoryItem } from "./memory";
import { zipTotalBytes } from "./zip-sizes.ts";

/** An address as typed (« unifood.ci », « www.unifood.ci/ ») made a full link. */
export const siteUrl = (v: string) => (/^https?:\/\//i.test(v) ? v : `https://${v}`);

/** One key per site: no scheme, no « www. », no trailing slash, case of the host ignored, query and anchor dropped. */
export function siteKey(url: string): string {
  try {
    const u = new URL(siteUrl(url.trim()));
    const path = u.pathname.replace(/\/+$/, "");
    return `${u.hostname.toLowerCase().replace(/^www\./, "")}${path}`;
  } catch {
    return url.trim().toLowerCase();
  }
}

// A link or a bare domain (« unifood.ci », « https://a.b/c »); a mail address or a word is not one.
const LINK = /^(?:https?:\/\/)?(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}(?::\d+)?(?:[/?#][^\s]*)?$/i;

/** The sites found in a pasted text or a file's text: one per line, or separated by commas, semicolons, spaces. */
export function parseSites(text: string): string[] {
  const out = new Map<string, string>();
  for (const raw of text.split(/[\s,;|"'<>()[\]]+/)) {
    const t = raw.replace(/[.,;:!?]+$/, "");
    if (!t || t.includes("@") || !LINK.test(t)) continue;
    let url: string;
    try {
      url = new URL(siteUrl(t)).toString().replace(/\/$/, "");
    } catch {
      continue;
    }
    const key = siteKey(url);
    if (!out.has(key)) out.set(key, url);
  }
  return [...out.values()];
}

/** The text of a list file: CSV or plain text as is, Excel (.xlsx) from its cells and links. */
export async function fileText(file: File): Promise<string> {
  if (!/\.xlsx$/i.test(file.name) && !file.type.includes("spreadsheetml")) return file.text();
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const parts = Object.keys(zip.files).filter((n) => /^xl\/(sharedStrings\.xml|worksheets\/(_rels\/)?sheet\d+\.xml(\.rels)?)$/.test(n));
  const texts = await Promise.all(parts.map((n) => zip.file(n)!.async("string")));
  // Cells (<t>, inline <is>) and hyperlinks (Target="…") are enough: the rest of the XML is dropped.
  return texts
    .join(" ")
    .replace(/Target="([^"]+)"/g, " $1 ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&");
}

/** A list file the window takes: Excel, CSV or plain text. */
export const isListFile = (file: File) => /\.(xlsx|csv|txt)$/i.test(file.name);

/** The item already in memory with this link, if any. */
export function sameSite(items: MemoryItem[], url: string): MemoryItem | undefined {
  const key = siteKey(url);
  return items.find((i) => i.kind === "website" && i.url && siteKey(i.url) === key);
}

const plainName = (n: string) => n.normalize("NFC").trim().toLowerCase();

/** The document already in memory under this file name (or title), if any. */
export function sameDocument(items: MemoryItem[], fileName: string): MemoryItem | undefined {
  const key = plainName(fileName);
  return items.find((i) => i.kind === "document" && [i.fileName, i.title].some((n) => n && plainName(n) === key));
}

// The back office hands over what the last try said, often an English line from a service. Said in French, with
// what happens next; an unknown text that is already French stays as is.
const ERRORS: [RegExp, string][] = [
  [/\b402\b|insufficient credits?|payment required|quota|credit/i, "Le service qui range la mémoire des Experts est à court de crédit : l’envoi reprendra quand il sera rechargé."],
  [/headers? overflow|header.*too large|\b431\b/i, "Ce site répond d’une façon que nous ne savons pas lire. Ajoutez plutôt une page précise du site, ou déposez son contenu en document."],
  [/\b40[13]\b|forbidden|unauthori[sz]ed|access denied|captcha|cloudflare/i, "Ce site refuse d’être lu par un robot. Déposez son contenu en document."],
  [/\b404\b|not found/i, "Cette page n’existe plus. Vérifiez l’adresse."],
  [/enotfound|getaddrinfo|dns|could not resolve|name not resolved/i, "Cette adresse ne mène à aucun site. Vérifiez l’orthographe."],
  [/timed? ?out|timeout|etimedout|econnreset|econnrefused|socket hang up|fetch failed|unreachable|injoignable/i, "Ce site ne répond pas pour l’instant. Il sera relu au prochain passage de la semaine."],
  [/too large|payload|\b413\b|file size/i, "Ce document est trop lourd pour être lu en une fois. Coupez-le en plusieurs fichiers."],
  [/unsupported|mime|content[- ]type|cannot parse|parse error/i, "Ce format n’est pas lisible par les Experts. Déposez-le en PDF ou en texte."],
  [/\b5\d\d\b|internal server error|bad gateway|service unavailable/i, "Le service qui range la mémoire ne répond pas pour l’instant. Réessayez plus tard."],
];

const ENGLISH = /\b(the|error|failed|request|response|could not|unable|http|invalid|status)\b|→|POST|GET/i;

export function memoryErrorText(raw: string | null | undefined): string | null {
  const t = (raw ?? "").trim();
  if (!t) return null;
  for (const [motif, texte] of ERRORS) if (motif.test(t)) return texte;
  return ENGLISH.test(t) ? "L’envoi n’a pas abouti. Supprimez-le puis ajoutez-le de nouveau ; si cela se répète, prévenez-nous." : t;
}

// The back office only reads PDF, Word and text: a PowerPoint, an Excel or a web page is made readable text in the
// browser before it is sent, under its own name. An old binary .ppt or .xls cannot be opened here: the member saves
// it in the new format.
export const unxml = (s: string) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, "&");
const byNumber = (a: string, b: string) => Number(a.match(/(\d+)\.xml$/)?.[1] ?? 0) - Number(b.match(/(\d+)\.xml$/)?.[1] ?? 0);

/** Converted before sending: PowerPoint, Excel, HTML. */
export const needsReading = (file: File) => /\.(pptx|xlsx|html?)$/i.test(file.name);
/** Old Office formats the browser cannot open. */
export const oldOffice = (file: File) => /\.(ppt|xls|pps)$/i.test(file.name);
/** A file read whole by the browser: past this it is refused before it is opened. */
export const MAX_OFFICE_BYTES = 40 * 1024 * 1024;
/** Inflated total, read from the zip directory before JSZip opens it: a zip bomb is refused. */
export const MAX_OFFICE_INFLATED_BYTES = 150 * 1024 * 1024;

/** Why an Office file is refused before it is opened, or null. */
export function officeTooLarge(data: ArrayBuffer): string | null {
  return data.byteLength > MAX_OFFICE_BYTES || zipTotalBytes(data) > MAX_OFFICE_INFLATED_BYTES
    ? "Ce document est trop lourd pour être lu ici. Déposez-le en PDF."
    : null;
}

/** `Id` → target of a `.rels` part, the target resolved against the folder of the part it describes. */
export function relTargets(rels: string, folder: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of rels.matchAll(/<Relationship\b([^>]*)\/?>/g)) {
    const id = m[1].match(/\bId="([^"]*)"/)?.[1];
    const target = m[1].match(/\bTarget="([^"]*)"/)?.[1];
    if (!id || !target) continue;
    const parts = target.startsWith("/") ? target.slice(1).split("/") : [...folder.split("/").filter(Boolean), ...target.split("/")];
    const path: string[] = [];
    for (const p of parts) p === ".." ? path.pop() : p !== "." && path.push(p);
    out.set(id, path.join("/"));
  }
  return out;
}

/** The slides in the order of the presentation, from `presentation.xml` and its relations. */
export function slideOrder(presentation: string, rels: string): string[] {
  const targets = relTargets(rels, "ppt");
  return [...presentation.matchAll(/<p:sldId\b[^>]*\br:id="([^"]*)"/g)].map((m) => targets.get(m[1])).filter((t): t is string => !!t);
}

/** Column index of a cell reference (« C7 » → 2). */
export const columnOf = (ref: string) => [...(ref.match(/^[A-Z]+/i)?.[0].toUpperCase() ?? "")].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

/** One sheet's rows, each cell at its column (`r`), empty cells kept as empty. */
export function sheetRows(xml: string, strings: readonly string[]): string[][] {
  return [...xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)].map((r) => {
    const row: string[] = [];
    for (const c of r[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const v = c[2]?.match(/<v>([^<]*)<\/v>/)?.[1] ?? c[2]?.match(/<t[^>]*>([^<]*)<\/t>/)?.[1] ?? "";
      const text = /\bt="s"/.test(c[1]) ? (strings[Number(v)] ?? "") : unxml(v);
      const ref = c[1].match(/\br="([A-Z]+)\d+"/i)?.[1];
      const at = ref ? columnOf(ref) : row.length;
      while (row.length < at) row.push("");
      row[at] = text;
    }
    return row;
  });
}

async function openZip(file: File) {
  if (file.size > MAX_OFFICE_BYTES) throw new Error("Ce document est trop lourd pour être lu ici. Déposez-le en PDF.");
  const data = await file.arrayBuffer();
  const refused = officeTooLarge(data);
  if (refused) throw new Error(refused);
  const { default: JSZip } = await import("jszip");
  return JSZip.loadAsync(data);
}

const runs = (xml: string, sep: string) => unxml([...xml.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => m[1]).join(sep)).trim();

async function slidesText(file: File): Promise<string> {
  const zip = await openZip(file);
  const presentation = await zip.file("ppt/presentation.xml")?.async("string");
  const presRels = await zip.file("ppt/_rels/presentation.xml.rels")?.async("string");
  const ordered = presentation && presRels ? slideOrder(presentation, presRels).filter((n) => zip.file(n)) : [];
  const slides = ordered.length ? ordered : Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort(byNumber);
  const out: string[] = [];
  for (const [i, n] of slides.entries()) {
    const xml = await zip.file(n)!.async("string");
    const paras = xml.split(/<\/a:p>/).map((p) => runs(p, "")).filter(Boolean);
    // A slide's notes are the ones its own relations name, never guessed from its number.
    const base = n.slice(n.lastIndexOf("/") + 1);
    const rels = await zip.file(`ppt/slides/_rels/${base}.rels`)?.async("string");
    const notesPath = rels ? [...relTargets(rels, "ppt/slides").values()].find((t) => /notesSlides\/notesSlide\d+\.xml$/.test(t)) : undefined;
    const notes = notesPath ? zip.file(notesPath) : null;
    const said = notes ? runs(await notes.async("string"), " ") : "";
    out.push(`## Diapositive ${i + 1}\n\n${paras.join("\n")}${said && !/^\d+$/.test(said) ? `\n\nNotes : ${said}` : ""}`);
  }
  return out.join("\n\n");
}

async function sheetsText(file: File): Promise<string> {
  const zip = await openZip(file);
  const shared = zip.file("xl/sharedStrings.xml");
  const strings = shared ? (await shared.async("string")).split(/<\/si>/).map((si) => unxml([...si.matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((m) => m[1]).join(""))) : [];
  const book = (await zip.file("xl/workbook.xml")?.async("string")) ?? "";
  const bookRels = await zip.file("xl/_rels/workbook.xml.rels")?.async("string");
  const targets = bookRels ? relTargets(bookRels, "xl") : new Map<string, string>();
  const declared = [...book.matchAll(/<sheet\b([^>]*)\/?>/g)].map((m) => ({
    name: unxml(m[1].match(/\bname="([^"]*)"/)?.[1] ?? ""),
    path: targets.get(m[1].match(/\br:id="([^"]*)"/)?.[1] ?? ""),
  }));
  const sheets = declared.some((d) => d.path && zip.file(d.path))
    ? declared.filter((d) => d.path && zip.file(d.path)).map((d) => ({ name: d.name, path: d.path! }))
    : Object.keys(zip.files).filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort(byNumber).map((path, i) => ({ name: declared[i]?.name ?? "", path }));
  const out: string[] = [];
  for (const [i, sh] of sheets.entries()) {
    const rows = sheetRows(await zip.file(sh.path)!.async("string"), strings);
    const kept = rows.filter((r) => r.some((c) => c.trim()));
    if (!kept.length) continue;
    out.push(`## ${sh.name || `Feuille ${i + 1}`}\n\n${kept.map((r) => r.map((c) => c.replace(/\s+/g, " ").trim()).join(" | ")).join("\n")}`);
  }
  return out.join("\n\n");
}

function pageText(html: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("script, style, noscript, svg, template").forEach((n) => n.remove());
  doc.querySelectorAll("br").forEach((n) => n.replaceWith("\n"));
  doc.querySelectorAll("p, div, li, h1, h2, h3, h4, h5, h6, tr, section, article, header, footer").forEach((n) => n.append("\n"));
  doc.querySelectorAll("a[href^='http']").forEach((a) => a.append(` (${a.getAttribute("href")})`));
  const title = doc.title.trim();
  const body = (doc.body?.textContent ?? "").replace(/[ \t ]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return title && !body.startsWith(title) ? `# ${title}\n\n${body}` : body;
}

/** The file the back office can read: the same name with .txt, holding the document's text. */
export async function readableDocument(file: File): Promise<File> {
  const text = /\.pptx$/i.test(file.name) ? await slidesText(file) : /\.xlsx$/i.test(file.name) ? await sheetsText(file) : pageText(await file.text());
  if (!text.trim()) throw new Error("Ce document ne contient aucun texte lisible. Déposez-le en PDF.");
  return new File([`${file.name}\n\n${text}\n`], `${file.name.replace(/\.[^.]+$/, "")}.txt`, { type: "text/plain" });
}
