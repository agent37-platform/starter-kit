// A Google Sheets, Docs or Slides' own name (Leslie, 07/12: « pourtant y'a bien un nom quand tu ouvres le
// gslides »). The chat only knew the name the Expert's text gave, so a bare link showed « Présentation sans
// nom ». Google gives the real name to anyone who may open the file by its link (og:title of the page); a
// private file answers 401 and keeps the name the text gave. No imports: tested.

import type { GoogleKind } from "./google-docs";

const PATH: Record<GoogleKind, string> = { sheets: "spreadsheets", docs: "document", slides: "presentation" };
const ID_RE = /^[\w-]{20,128}$/;

/** The page Google serves for a document, or null for an id that is not one. */
export function googlePage(kind: string, id: string): string | null {
  if (!(kind in PATH) || !ID_RE.test(id)) return null;
  return `https://docs.google.com/${PATH[kind as GoogleKind]}/d/${id}/edit`;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", "#39": "'", nbsp: " " };
const decode = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) =>
    e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENTITIES[e.toLowerCase()] ?? m,
  );

/** Names Google gives a page that is not the document (sign-in, error, the format alone). */
const NOT_A_NAME = /^(?:google (?:sheets|docs|slides|drive)(?:\s*-\s*(?:sign in|connexion|se connecter))?|sign in|connexion|se connecter|page not found|introuvable|untitled .*|sans titre)$/i;

/** The document's name in the page Google served, or null when the page does not give one. */
export function titleFromGoogleHtml(html: string): string | null {
  const og = /<meta\s+property="og:title"\s+content="([^"]*)"/i.exec(html)?.[1];
  const tag = /<title>([^<]*)<\/title>/i.exec(html)?.[1]?.replace(/\s+-\s+Google (?:Sheets|Docs|Slides|Drive)\s*$/i, "");
  for (const raw of [og, tag]) {
    const t = raw ? decode(raw).replace(/\s+/g, " ").trim().slice(0, 120) : "";
    if (t && !NOT_A_NAME.test(t)) return t;
  }
  return null;
}

export const TITLE_KEEP_MS = 24 * 60 * 60 * 1000;
export const FAILURE_RETRY_MS = 5 * 60 * 1000;

/** Google slow, unreachable or erring (no status, 429, 5xx): no answer, asked again soon. A 3xx/401/404 is one. */
export function isTransientFailure(status: number | null): boolean {
  return status === null || status === 429 || status >= 500;
}

export type FoundTitle = { t: string | null; at: number; failed?: boolean };

/** Whether a kept answer still holds: a name always, a "no name" for a day, a failure five minutes. */
export function stillFresh(f: FoundTitle | undefined, now: number): boolean {
  if (!f) return false;
  if (f.t) return true;
  return now - f.at < (f.failed ? FAILURE_RETRY_MS : TITLE_KEEP_MS);
}
