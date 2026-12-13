// Livrables seen two ways (SACRI, Leslie 11/12: « la vue de base est trop messy », « comme Google Drive, par
// projet », « aussi par Expert »): projects whatever Expert worked in them, the regular follow-ups apart, and
// what the member imported apart from what the Experts made. Pure: `node --test` runs it as it is.
import { isArchived, splitVersions } from "./drive-versions.ts";

export interface TreeFile {
  name: string;
  path: string;
  type: string;
  modified: number;
  hidden?: boolean;
}

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Two folders of the same name, in two Experts' drives, are one project. */
export const projectKey = (name: string): string => fold(name);

// A date in a file's name (« 251211_veille.pdf », « veille-2025-12-11.pdf », « AO du 11-12-2025 »).
const DATED = /(^|[^0-9])(\d{6}|\d{8}|\d{4}[-_.]\d{2}[-_.]\d{2}|\d{2}[-_.]\d{2}[-_.]\d{4})([^0-9]|$)/;

/** A regular follow-up: three dated editions or more, and they make most of the folder (a routine's output). */
export function isFollowUp(names: readonly string[]): boolean {
  const dated = names.filter((n) => DATED.test(n)).length;
  return dated >= 3 && dated * 2 >= names.length;
}

// What a project shows: its outputs. Working files, drafts (« _travail »), previews, what was imported and the archive stay out.
const WORKING_FILE = /\.(md|markdown|srt|vtt|py|pyc|js|mjs|cjs|ts|sh|json|jsonl|yaml|yml|toml|log|lock|env|ini|cfg|sqlite|db|tmp|bak|css|map)$/i;
const OUT_FOLDER = /^(recus|reçus|pieces jointes|pièces jointes|memoire|mémoire|memory|__pycache__|cache|caches|node_modules|tmp|temp|venv|apercus?|aperçus?|previews?|vignettes?|thumbnails?|miniatures?)$/i;
const MEMBER_FOLDER = /(^|\/)(pi[eè]ces jointes|re[cç]us)(\/|$)/i;

export interface ProjectFile<T extends TreeFile = TreeFile> {
  file: T;
  /** Older versions of the same document (« devis_v2 » when « devis_v3 » is shown), newest first. */
  older: T[];
}

/** The outputs under `folder` (any depth), each document once with its older versions, newest first. */
export function projectFiles<T extends TreeFile>(entries: readonly T[], folder: string): ProjectFile<T>[] {
  const inside = entries.filter((e) => {
    if (e.type === "directory" || e.hidden || !e.path.startsWith(`${folder}/`) || isArchived(e.path)) return false;
    const parts = e.path.slice(folder.length + 1).split("/");
    if (parts.slice(0, -1).some((p) => p.startsWith(".") || p.startsWith("_") || OUT_FOLDER.test(p.normalize("NFC")))) return false;
    return !parts.at(-1)!.startsWith(".") && !WORKING_FILE.test(e.name);
  });
  const byDir = new Map<string, T[]>();
  for (const e of inside) {
    const dir = e.path.slice(0, e.path.lastIndexOf("/"));
    byDir.set(dir, [...(byDir.get(dir) ?? []), e]);
  }
  const out: ProjectFile<T>[] = [];
  for (const group of byDir.values()) {
    const { current, older } = splitVersions(group);
    for (const file of current) {
      const key = versionKey(file.name);
      out.push({ file, older: key ? older.filter((o) => versionKey(o.name) === key) : [] });
    }
  }
  return out.sort((a, b) => (b.file.modified || 0) - (a.file.modified || 0) || a.file.name.localeCompare(b.file.name, "fr"));
}

const versionKey = (name: string) => {
  const m = /^(.*?)[-_ .]v(\d{1,4})(\.[^.]+)?$/i.exec(name.trim());
  return m && m[1] ? `${m[1].toLowerCase()}${(m[3] ?? "").toLowerCase()}` : null;
};

/** What the member imported (chat attachments, « Reçus » of an Expert), newest first; never the archive. */
export function importedFiles<T extends TreeFile>(entries: readonly T[]): T[] {
  return entries
    .filter((e) => e.type !== "directory" && !e.hidden && !e.name.startsWith(".") && MEMBER_FOLDER.test(e.path.normalize("NFC")) && !isArchived(e.path))
    .sort((a, b) => (b.modified || 0) - (a.modified || 0));
}

/** The Expert folder a drive path lies in (« Fatima » for …/Livrables/Fatima/Reçus/x.pdf), or null at the root. */
export function ownerFolderOf(path: string): string | null {
  const m = /\/Livrables\/([^/]+)\/.+/.exec(path) ?? /^~\/Livrables\/([^/]+)\/.+/.exec(path);
  return m ? m[1] : null;
}

/** « Balance-agee » → « Balance agee », « veille-concurrentielle » → « Veille concurrentielle »: a folder's name as a title. */
export function projectTitle(name: string): string {
  const t = name.replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
  return t ? t.charAt(0).toLocaleUpperCase("fr") + t.slice(1) : name;
}

/** True when deleting `items` leaves none of `shown` (the open project's files): the page goes back to Livrables. */
export function emptiesProject(shown: readonly { agentId: string; path: string }[], items: readonly { agentId: string; path: string }[]): boolean {
  const gone = new Set(items.map((i) => `${i.agentId}\u0000${i.path}`));
  return shown.length > 0 && shown.every((f) => gone.has(`${f.agentId}\u0000${f.path}`));
}

/** The « Supprimer ce projet ? » sentence: the number of files that really go (versions too) and whose folders they are
 * in, since a project groups the folders of the same name of several Experts (review of Sélim, 12/12). */
export function projectDeleteText(name: string, files: number, experts: readonly string[]): string {
  const what = files === 1 ? "1 fichier" : `${files} fichiers`;
  const who = experts.length > 1 ? ` chez ${experts.slice(0, -1).join(", ")} et ${experts[experts.length - 1]}` : experts.length === 1 ? ` chez ${experts[0]}` : "";
  return `« ${name} » : ${what}${who}, versions précédentes comprises, disparaissent pour toute l’entreprise. Les dossiers et ce que la page ne montre pas restent. Les Experts ne pourront plus se servir de ces fichiers.`;
}
