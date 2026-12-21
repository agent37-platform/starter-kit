import { isProposal, type ProposalRow } from "./proposals.ts";
import type { ChatMarks, ChatProject } from "./chat-marks.ts";

// « Updates »: what an Expert brings up on its own lands in one fixed conversation at the
// head of its rail, as cards, instead of a new conversation per proposal. Taking one up (Creuser, Oui) makes it a
// conversation of the list, filed in the project it names; Updates keeps a link to it. No `@/` imports: tested.

/** The rail's address for Updates: ?session=updates. Hermes ids never take this form. */
export const UPDATES_SESSION = "updates";
export const isUpdates = (id: string | null | undefined) => id === UPDATES_SESSION;

const MAX_KEPT = 500;
const fold = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** A proposal not taken up yet: a card of Updates, not a row of the list. */
export function inUpdates(s: ProposalRow, key: string, marks: ChatMarks): boolean {
  return isProposal(s) && !(marks.dug ?? []).includes(key);
}

/** Taken up: out of Updates into the list, in the project it names unless it already sits in one. */
export function dig(marks: ChatMarks, key: string, projectId?: string | null): ChatMarks {
  const next: ChatMarks = {
    ...marks,
    dug: [key, ...(marks.dug ?? []).filter((k) => k !== key)].slice(0, MAX_KEPT),
    later: (marks.later ?? []).filter((k) => k !== key),
  };
  if (projectId && !marks.inProject?.[key]) next.inProject = { ...(marks.inProject ?? {}), [key]: projectId };
  return next;
}

/** « Plus tard » puts a card aside, at the bottom of Updates; « Reprendre » brings it back. */
export function setLater(marks: ChatMarks, key: string, on: boolean): ChatMarks {
  const rest = (marks.later ?? []).filter((k) => k !== key);
  return { ...marks, later: on ? [key, ...rest].slice(0, MAX_KEPT) : rest };
}

/** The project a proposal names (its title first, then its text), the longest name winning; null when none. */
export function projectNamed(title: string, text: string, projects: readonly ChatProject[]): ChatProject | null {
  const words = (t: string) => ` ${fold(t).replace(/[^\p{L}\p{N}]+/gu, " ")} `;
  const hay = [words(title), words(text)];
  const sorted = [...projects].sort((a, b) => b.name.length - a.name.length);
  for (const h of hay) {
    const hit = sorted.find((p) => {
      const n = words(p.name).trim();
      return n.length >= 3 && h.includes(` ${n} `);
    });
    if (hit) return hit;
  }
  return null;
}

const GREETING = /^(?:bonjour|bonsoir|salut|hello|coucou)(?:\s+[^\s.!?,]+){0,2}\s*[.!,]\s*/i;

/** What a card says: the first lines that say something, cards, tags and tables out, at most `max` characters. */
export function updateSummary(text: string, max = 260): string {
  const body = text
    .replace(/```[\s\S]*?(```|$)/g, "\n")
    .replace(/<(yelema-[\w-]+)[^>]*>[\s\S]*?<\/\1>/g, "\n")
    .replace(/<[^>]+>/g, "");
  let out = "";
  for (const raw of body.split("\n")) {
    if (/^\s*\|/.test(raw) || /^\s*[-=_*]{3,}\s*$/.test(raw) || /^\s*#/.test(raw)) continue;
    const line = raw
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/[*_`>~]+/g, "")
      .replace(/^\s*(?:[-•]|\d+[.)])\s+/, "")
      .replace(/\s+/g, " ")
      .trim()
      .replace(out ? /^$/ : GREETING, "")
      .trim();
    if (line.replace(/[^\p{L}\p{N}]/gu, "").length < 3) continue;
    out = out ? `${out} ${line}` : line;
    if (out.length >= max) break;
  }
  if (out.length <= max) return out;
  const cut = out.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max / 2)).trimEnd()}…`;
}

// A routine pass may bring up several facts, one block each between `---` lines (Leslie, 10/12 : « vois si tout ça va
// dans Updates »): each becomes its own card, named by its first bold words, else its first sentence.
export interface UpdateFact {
  title: string;
  text: string;
}

const RULE = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/m;
const ICON = /^\s*(\p{Extended_Pictographic}\uFE0F?)\s*/u;
// A heading that is not the fact: « Mise à jour : le devis est signé. » is titled by what follows.
const LABEL = /^(?:mise à jour|rappel|info|à noter)\s*:\s*/i;
// A period that does not end a sentence: an initial or a choice (« A. »), « M. », « Dr. »… but « à 10 h. » does.
const NO_END = /(?:^|[\s(«"])(?:\p{L}|Mmes?|Mlle|MM|Dr|Pr|Me|Mgr|Ste?|etc|cf|réf|tél|n°)\.$/iu;

const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** The first sentence of a text, `.` after an abbreviation, an initial or a choice letter not ending it. */
export function firstSentence(text: string): string {
  for (const m of text.matchAll(/[.!?…]+(?=\s+["«(\p{Lu}\p{Extended_Pictographic}])/gu)) {
    const head = text.slice(0, m.index + m[0].length);
    if (!NO_END.test(head) || /\d\s?h\.$/.test(head)) return head;
  }
  return text;
}

/** The facts of a proposal's text: one per block between `---` lines; a single block gives a single fact. */
export function updateFacts(text: string, maxTitle = 90): UpdateFact[] {
  const blocks = text
    .replace(/```[\s\S]*?(```|$)/g, (m) => m.replace(/^\s*-{3,}\s*$/gm, ""))
    .split(RULE)
    .map((b) => b.trim())
    .filter((b) => b.replace(/[^\p{L}\p{N}]/gu, "").length >= 3);
  if (blocks.length < 2) return [{ title: "", text: text.trim() }];
  return blocks.map((b) => {
    // The title is the fact's first sentence, on its first line (« Mon avis » or a list below is not in it).
    const line = b.split("\n").map((l) => updateSummary(l, 1000)).find(Boolean) ?? "";
    const icon = line.match(ICON)?.[1];
    let title = firstSentence(capital(line.replace(ICON, "").replace(LABEL, ""))).replace(/[\s:;,]+$/, "");
    if (title.length > maxTitle) title = `${title.slice(0, title.lastIndexOf(" ", maxTitle - 1)).trimEnd()}…`;
    if (icon) title = `${icon} ${title}`;
    return { title, text: b };
  });
}

// A deliverable link: its card shows it under the text.
const DELIVERABLE = /\s*:?\s*\[([^\]]*)\]\((?:<)?(?:file:\/\/|sandbox:)?(?:\/home\/node|~)?\/?Livrables\/[^)]*\)/g;

/** A fact's card text: its summary without the title it already shows, starting on a capital. */
export function factBody(text: string, title: string, max = 260): string {
  const t = title.replace(/…$/, "").replace(ICON, "");
  // A link closing its line leaves the text; inside a sentence, its name stays so the sentence still reads.
  const bare = text
    .replace(DELIVERABLE, (m, name: string, at: number, all: string) => (/^[ \t]*(?:\n|$)/.test(all.slice(at + m.length)) ? "." : m.replace(/\[[^\]]*\]\([^)]*\)/, name)))
    .replace(/\.\s*\./g, ".");
  let out = capital(updateSummary(bare, max + title.length).replace(ICON, "").replace(LABEL, ""));
  if (t && out.startsWith(t)) out = out.slice(t.length).replace(/^[\s,;:.!?–-]+/, "");
  out = capital(out);
  if (out.length <= max) return out;
  const cut = out.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max / 2)).trimEnd()}…`;
}

/** The card's text and the Expert's « Mon avis : », shown apart. */
export function splitAvis(summary: string): { fact: string; avis: string } {
  const at = summary.search(/(?:^|\s)Mon avis\s*:/);
  if (at < 0) return { fact: summary, avis: "" };
  return { fact: summary.slice(0, at).trim(), avis: summary.slice(at).replace(/^\s*Mon avis\s*:\s*/, "") };
}

/** The answer of a routine pass: its first turn's last words, never a reply to « Oui, vas-y » taken up after. */
export function passAnswer(history: readonly { role: string; content?: string | null }[]): string {
  let answer = "";
  for (const m of history) {
    if (m.role === "user" && answer) break;
    if (m.role === "assistant" && m.content?.trim()) answer = m.content;
  }
  return answer;
}

/** A fact's own key, under its conversation's: « Plus tard » and « Oui, vas-y » act on one card, not the whole pass. */
export const factKey = (key: string, index: number) => `${key}#${index}`;

/** The day heading a card sits under: Aujourd’hui, Hier, else the weekday and date. */
export function dayLabel(at: number, now = Date.now()): string {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  if (at >= start.getTime()) return "Aujourd’hui";
  if (at >= start.getTime() - 86_400_000) return "Hier";
  const d = new Date(at).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
  return d.charAt(0).toUpperCase() + d.slice(1);
}
