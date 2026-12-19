"use client";

import { memo, useMemo, useState, type MouseEvent } from "react";
import { unblockLinks } from "@/lib/blocked-links";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { defaultRehypePlugins, Streamdown } from "streamdown";
import type { PluggableList } from "unified";
import "streamdown/styles.css";
import { ANGLED, BARE, citedFolder, CODE, folderLabel, FOLDER_BARE, FOLDER_CODE, isHiddenInChat, LINKED, normDrivePath, noteFolder, openTarget, safeDecode } from "@/lib/drive-links";
import { directLink, externalImagesAsLinks, ownLink, strictSchema } from "@/lib/markdown-safety";
import type { SanitizeSchema } from "@/lib/markdown-safety";
import { paragraphCache } from "@/lib/paragraph-cache";
import { replyLines } from "@/lib/reply-lines";
import { agentTabPath } from "@/lib/expert-tabs";
import type { FileEntry } from "@/components/files/types";
import { knownLinkLabel } from "@/lib/mail-format";
import { stepLine } from "@/lib/step-line";
import { StepProgress } from "./StepProgress";

// Loaded on a click only, and apart: FilePreview itself renders markdown with this component.
const FilePreview = dynamic(() => import("@/components/files/FilePreview").then((m) => m.FilePreview), { ssr: false });

const OPEN_LINK = /\[([^\]\n]*)\]\(<?((?:https?:\/\/[^\s)>]+)?\/livrables\/ouvrir\?p=[^\s)>]+)>?\)/g;
const OPEN_BARE = /(^|[\s(«])((?:https?:\/\/[^\s)<>]+)\/livrables\/ouvrir\?p=[^\s)<>»]+)/g;
const HIDDEN_LINK = /\[([^\]\n]*)\]\(<?(?:file:\/\/|sandbox:)?((?:\/home\/node|~)\/Livrables\/[^)>\n]+)>?\)/g;

// Experts give the drive path of what they saved (see lib/drive-paths.ts for the drive itself); turn those paths into download links (the
// browser can't open file:// links or instance paths, and Streamdown blocks them). A working note or memory file keeps its name, unlinked.
// A folder the Expert cites opens in Livrables, at that folder (Leslie, 27/10: « tu peux pas les rendre
// par défaut cliquables, sinon ça sert à rien »).
// `files` collects each link's text and the drive path behind it: a click on one opens its preview.
function linkDriveFiles(content: string, agentId: string, profileId?: string | null, files?: Map<string, string>): string {
  const url = (path: string) =>
    `/api/agents/${agentId}/files/content?path=${encodeURIComponent(normDrivePath(path))}&disposition=attachment`;
  // A link's text is markdown: an underscore or a star in a file name must not turn into emphasis.
  const md = (label: string) => label.replace(/([_*\[\]])/g, "\\$1");
  const name = (path: string) => md(safeDecode(path.split("/").pop() ?? path));
  const link = (label: string, path: string) => {
    const note = noteFolder(path);
    // A note opens in its preview now (PDF du 30/10 : « un .md n'ouvrait rien »), its folder as before
    // when the preview cannot be shown.
    if (note) files?.set(folderLabel(path), normDrivePath(path));
    if (note) return `[${md(folderLabel(path))}](${agentTabPath(agentId, "files", profileId)}?dossier=${encodeURIComponent(note)})`;
    if (isHiddenInChat(path)) return label;
    files?.set(safeDecode(path.split("/").pop() ?? path), normDrivePath(path));
    return `[${label}](${url(path)})`;
  };
  // The Experts also write a deliverable as a full address (« https://<client>.app.yelema.ai/livrables/ouvrir?p=… »,
  // made for Telegram). In the chat it opens beside the conversation like any other file, never on the Livrables
  // page (Leslie, 02/11 : « je dois repartir en arrière pour repartir dans la conversation »); a folder opens in
  // Livrables, as a cited folder does.
  const opened = (label: string | null, href: string) => {
    const t = openTarget(href);
    if (!t) return null;
    if (!t.file) return folderLink(t.path, agentId, profileId);
    const text = label?.trim() || name(t.path);
    // A working file (« compte-rendu.json ») is never a link, even written as a full address (Leslie, 20/11).
    if (isHiddenInChat(t.path)) return text;
    files?.set(text.replace(/\\([_*\[\]])/g, "$1").replace(/[*_]/g, "").trim(), t.path);
    return `[${text}](${url(t.path)})`;
  };
  const linked = withoutFileOnlyLines(content)
    .replace(OPEN_LINK, (m, label: string, href: string) => opened(label, href) ?? m)
    .replace(OPEN_BARE, (m, lead: string, href: string) => {
      const l = opened(null, href);
      return l ? `${lead}${l}` : m;
    })
    .replace(HIDDEN_LINK, (m, label: string, path: string) => {
      if (isHiddenInChat(path)) return label;
      files?.set(label.replace(/[*_]/g, "").trim(), normDrivePath(path));
      return m;
    })
    .replace(ANGLED, (_m, path: string) => `](${url(path)})`)
    .replace(LINKED, (_m, path: string) => `](${url(path)})`)
    .replace(CODE, (_m, path: string) => link(name(path), path))
    .replace(BARE, (_m, lead: string, path: string) => `${lead}${link(name(path), path)}`)
    .replace(FOLDER_CODE, (m, path: string) => folderLink(path, agentId, profileId) ?? m)
    .replace(FOLDER_BARE, (m, lead: string, path: string) => {
      const l = folderLink(path, agentId, profileId);
      return l ? `${lead}${l}` : m;
    });
  // Last: no link left for Streamdown to block (« [blocked] » after its text).
  return unblockLinks(linked, (path) => {
    if (isHiddenInChat(path)) return null;
    files?.set(safeDecode(path.split("/").pop() ?? path), normDrivePath(path));
    return url(path);
  });
}

// A line that only points at a working file (« Fichier : compte-rendu.json », a link or not) says nothing to the
// member: it goes (Leslie, 20/11 : « trop de texte technique »).
const FILE_ONLY_LINE = /^[ \t>*_-]*(?:[\p{L} ]{1,24}\s*:\s*)?[*_]*\s*\[?([^\s\]()]+)\]?(?:\(([^)\s]+)\))?[*_]*\s*(?:↗)?\s*$/u;
// A long bare address (« https://mstudio-frames.onrender.com/share/frame/95b3…eba5 ») reads as what it opens (« Ouvrir
// le tableur », « Ouvrir dans Gmail »), else its site's name, still a link: the full string was technical text across
// two lines (Leslie, 20/11), and « mail.google.com » alone did not say it was the draft to send (BYD, 14/12).
const LONG_BARE_URL = /(^|[ \t])(https?:\/\/([^\s/)<>\]]+)[^\s)<>\]]{30,}?)(?=[.,;!?]?(?:\s|$))/gm;
function shortBareUrls(content: string): string {
  // A deliverable's own address keeps its handling below (its file name, its preview).
  return content.replace(LONG_BARE_URL, (m, lead: string, url: string, host: string) =>
    openTarget(url) ? m : `${lead}[${knownLinkLabel(url) ?? host.replace(/^www\./, "")}](${url})`,
  );
}

function withoutFileOnlyLines(content: string): string {
  return shortBareUrls(content)
    .split("\n")
    .filter((line) => {
      const m = FILE_ONLY_LINE.exec(line);
      if (!m) return true;
      const target = safeDecode(m[2] ?? m[1]);
      const path = openTarget(target)?.path ?? target;
      return !(/\.[a-z0-9]{1,6}$/i.test(path.split("?")[0]) && isHiddenInChat(path.split("?")[0]));
    })
    .join("\n");
}

function folderLink(path: string, agentId: string, profileId?: string | null): string | null {
  const folder = citedFolder(path);
  if (!folder) return null;
  const label = folderLabel(folder).replace(/([_*\[\]])/g, "\\$1");
  return `[${label}](${agentTabPath(agentId, "files", profileId)}?dossier=${encodeURIComponent(folder)})`;
}

// Our own links and https pages open at once in a new tab; anything else (http, credentials in the address) asks first.
const LINK_SAFETY = { enabled: true, onLinkCheck: directLink };
// A text from outside the company (an external guest of a salon): every link but ours shows its address first.
const LINK_SAFETY_ASK = { enabled: true, onLinkCheck: ownLink };

// Streamdown's own (raw HTML, sanitizing by allow-list, link hardening), its allow-list narrowed and remote
// pictures turned into links in between. The order matters: nothing runs after `raw` unsanitized.
const [sanitize, schema] = defaultRehypePlugins.sanitize as unknown as [unknown, SanitizeSchema];
const REHYPE = [defaultRehypePlugins.raw, [sanitize, strictSchema(schema)], externalImagesAsLinks, defaultRehypePlugins.harden] as PluggableList;

const FR = {
  close: "Fermer",
  copied: "Copié",
  copyCode: "Copier le code",
  copyLink: "Copier le lien",
  copyTable: "Copier le tableau",
  copyTableAsCsv: "Copier en CSV",
  copyTableAsMarkdown: "Copier en Markdown",
  copyTableAsTsv: "Copier en TSV",
  downloadDiagram: "Télécharger le schéma",
  downloadFile: "Télécharger le fichier",
  downloadImage: "Télécharger l’image",
  downloadTable: "Télécharger le tableau",
  downloadTableAsCsv: "Télécharger en CSV",
  downloadTableAsMarkdown: "Télécharger en Markdown",
  exitFullscreen: "Quitter le plein écran",
  externalLinkWarning: "Ce lien ouvre un site extérieur à Yelema.",
  imageNotAvailable: "Image indisponible",
  openExternalLink: "Ouvrir le lien externe ?",
  openLink: "Ouvrir le lien",
  viewFullscreen: "Plein écran",
};

// Streaming-aware markdown: Streamdown tolerates incomplete markdown (unclosed fences, partial
// tables) so we can feed it the running output buffer on every delta without flicker.
export const Markdown = memo(function Markdown({ content, agentId, profileId, askLinks }: { content: string; agentId?: string; profileId?: string | null; askLinks?: boolean }) {
  const router = useRouter();
  // Streamdown opens every link in a new tab; a cited folder opens in this one, in Livrables. Its link
  // reads as the folder itself (« Livrables/Fatima/… »), which is how it is told apart from a file.
  const openFolder = (e: MouseEvent<HTMLDivElement>) => {
    const el = (e.target as Element).closest?.("[data-streamdown=link]");
    const label = el?.textContent?.trim() ?? "";
    const folder = agentId && /^Livrables\//.test(label) ? (citedFolder(label) ?? noteFolder(label)) : null;
    if (!folder || !agentId) return;
    e.preventDefault();
    e.stopPropagation();
    router.push(`${agentTabPath(agentId, "files", profileId)}?dossier=${encodeURIComponent(folder)}`);
  };
  // A delivered file opens in its preview, with « Télécharger » there, rather than downloading at once
  // (PDF du 30/10 : « aperçu et téléchargement dans le chat »).
  // A live answer grows by the delta: its finished paragraphs are linked once (no rewrite spans a blank line).
  const linked = useMemo(
    () =>
      paragraphCache(
        (part: string) => {
          const files = new Map<string, string>();
          return { text: agentId ? linkDriveFiles(part, agentId, profileId, files) : part, files };
        },
        (a, b) => ({ text: a.text + b.text, files: b.files.size ? new Map([...a.files, ...b.files]) : a.files })
      ),
    [agentId, profileId]
  );
  // « Étape 5 sur 7 : … » at the top of a reply is drawn as steps, never as text (Leslie, 05/12).
  const step = useMemo(() => stepLine(content), [content]);
  const { text, files } = useMemo(() => {
    const out = linked(step ? step.rest : content);
    return { text: replyLines(out.text), files: out.files };
  }, [content, step, linked]);
  const [preview, setPreview] = useState<FileEntry | null>(null);
  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    const el = (e.target as Element).closest?.("[data-streamdown=link]");
    const path = agentId ? files.get(el?.textContent?.trim() ?? "") : undefined;
    if (!path) return openFolder(e);
    e.preventDefault();
    e.stopPropagation();
    const name = path.split("/").pop() ?? path;
    setPreview({ name, path, type: "file", size: null, modified: 0 } as FileEntry);
  };
  return (
    <div onClickCapture={onClick}>
      {step && <StepProgress step={step} />}
      <Streamdown className="chat-markdown text-[15px] leading-relaxed" linkSafety={askLinks ? LINK_SAFETY_ASK : LINK_SAFETY} translations={FR} rehypePlugins={REHYPE}>
        {text}
      </Streamdown>
      {preview && agentId && <FilePreview agentId={agentId} entry={preview} onClose={() => setPreview(null)} />}
    </div>
  );
});
