import { isRunTitle } from "./routines.ts";

// What an expert brings up on its own (a routine run that delivered something) is a conversation of the
// rail like any other, under « Tout », and a notification that says what it proposes (Leslie, 05/12:
// « pour la proactivité, ça doit donner lieu à des conversations dans le chat, et des notifications »).
// No `@/` imports: tested.

export interface ProposalRow {
  title: string | null;
  routine?: string | null;
  background?: boolean;
}

/** A routine run that delivered (a background task is not one: it stays with the routines). */
export function isProposal(s: ProposalRow): boolean {
  return !!s.routine && !s.background;
}

/** Its name in the rail: the title the engine gave it from its subject, else its routine's name. */
export function proposalLabel(s: ProposalRow): string {
  const t = (s.title ?? "").trim();
  return !isRunTitle(t) && t !== (s.routine ?? "").trim() ? t : (s.routine ?? "").trim() || "Routine";
}

const GREETING = /^(?:bonjour|bonsoir|salut|hello|coucou)(?:\s+[^\s.!?,]+){0,2}\s*[.!,]\s*/i;
const PLAIN = (l: string) =>
  l
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`#>|~]+/g, "")
    .replace(/^\s*(?:[-•]|\d+[.)])\s+/, "")
    .replace(/\s+/g, " ")
    .trim();

/** The sentence a notification shows: the first one that says something, past a greeting, at most `max` characters. */
export function proposalLine(text: string, max = 120): string {
  const body = text.replace(/```[\s\S]*?```/g, "\n");
  for (const raw of body.split("\n")) {
    if (/^\s*\|/.test(raw) || /^\s*[-=_*]{3,}\s*$/.test(raw)) continue;
    const line = PLAIN(raw).replace(GREETING, "").trim();
    if (line.replace(/[^\p{L}\p{N}]/gu, "").length < 3) continue;
    const first = /^(.+?[.!?])(\s|$)/u.exec(line)?.[1] ?? line;
    if (first.length <= max) return first;
    const cut = first.slice(0, max - 1);
    return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max / 2)).trimEnd()}…`;
  }
  return "";
}

/**
 * The notification's title: its subject, as the phone shows a task (Leslie, 06/12, ChatGPT's « Tri quotidien des
 * mails »): the name the engine gave the run, else its routine; who proposes only when neither is known.
 */
export function proposalTitle(name: string, subject?: string | null): string {
  return subject?.trim() || `${name} vous propose`;
}

/** Under that title, who speaks and the first sentence: « Djénéba : Lucien demande un descriptif avant 16 h. » */
export function proposalBody(name: string, line: string, subject?: string | null): string {
  if (!subject?.trim()) return line;
  return line ? `${name} : ${line}` : name;
}
