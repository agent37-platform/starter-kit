// Cards an Expert lays in its reply (Leslie, 01/12, modèles ChatGPT et Claude): a tool to connect without leaving the
// chat, and the choices to make before a heavy task, answered in one go. The Expert writes them as fenced blocks,
// which every other channel (Telegram, e-mail) shows as plain text:
//
//   ```yelema-connecter
//   googlesheets
//   ```
//
//   ```yelema-choix
//   {"questions": [{"question": "Comment je travaille ?", "options": ["Par lots", "Un test à la fois"], "conseil": "Par lots"}],
//    "valider": "Valider et lancer"}
//   ```
//
// Anything malformed stays out of sight rather than show raw JSON; a block still being written is hidden until it closes.
// No imports: tested on its own.

export type ChatCard =
  | { kind: "connect"; slug: string }
  | { kind: "choice"; questions: ChoiceQuestion[]; submit: string }
  /** A request to change the company's own app (« Soumettre un besoin »), its state read from the drive (lib/evolutions.ts). */
  | { kind: "evolution"; id: string };

export interface ChoiceQuestion {
  question: string;
  options: string[];
  /** The option the Expert advises, preselected. */
  advised: number;
}

export type ReplySegment = { kind: "text"; text: string } | { kind: "card"; card: ChatCard };

const BLOCK = /```yelema-(connecter|choix|evolution)[ \t]*\n([\s\S]*?)\n[ \t]*```[ \t]*(?:\n|$)/g;
const OPEN = /```yelema-(?:connecter|choix|evolution)\b[\s\S]*$/;
const SLUG = /^[a-z0-9][a-z0-9_-]{1,60}$/;
// Same shape as lib/evolutions.ts isEvolutionId (no imports here).
const EVOLUTION_ID = /^[a-z0-9][a-z0-9-]{1,60}$/;
const MAX_QUESTIONS = 6;
const MAX_OPTIONS = 6;
const MAX_TEXT = 200;
const SUBMIT = "Valider";

const short = (v: unknown): string | null => (typeof v === "string" && v.trim() && v.trim().length <= MAX_TEXT ? v.trim() : null);

function card(kind: string, body: string): ChatCard | null {
  if (kind === "evolution") {
    const id = body.trim().toLowerCase();
    return EVOLUTION_ID.test(id) ? { kind: "evolution", id } : null;
  }
  if (kind === "connecter") {
    const slug = body.trim().toLowerCase();
    return SLUG.test(slug) ? { kind: "connect", slug } : null;
  }
  let raw: unknown;
  try {
    raw = JSON.parse(body);
  } catch {
    return null;
  }
  const qs = raw && typeof raw === "object" && Array.isArray((raw as { questions?: unknown }).questions) ? (raw as { questions: unknown[] }).questions : [];
  const questions: ChoiceQuestion[] = [];
  for (const q of qs.slice(0, MAX_QUESTIONS)) {
    if (!q || typeof q !== "object") continue;
    const o = q as Record<string, unknown>;
    const question = short(o.question);
    const options = Array.isArray(o.options) ? o.options.map(short).filter((x): x is string => x !== null).slice(0, MAX_OPTIONS) : [];
    if (!question || options.length < 2) continue;
    questions.push({ question, options, advised: advisedIndex(o.conseil, options) });
  }
  if (!questions.length) return null;
  return { kind: "choice", questions, submit: short((raw as { valider?: unknown }).valider) ?? SUBMIT };
}

// The packs write `conseil` as the option's own words (remise-dans-le-chat); an index is read too.
function advisedIndex(conseil: unknown, options: string[]): number {
  if (Number.isInteger(conseil) && (conseil as number) >= 0 && (conseil as number) < options.length) return conseil as number;
  const i = typeof conseil === "string" ? options.indexOf(conseil.trim()) : -1;
  return i >= 0 ? i : 0;
}

/** The reply in order: its text, and each card where the Expert placed it. */
export function replySegments(content: string): ReplySegment[] {
  const out: ReplySegment[] = [];
  let at = 0;
  const push = (text: string) => {
    if (text.trim()) out.push({ kind: "text", text });
  };
  for (const m of content.matchAll(BLOCK)) {
    push(content.slice(at, m.index));
    const c = card(m[1], m[2]);
    if (c) out.push({ kind: "card", card: c });
    at = (m.index ?? 0) + m[0].length;
  }
  push(content.slice(at).replace(OPEN, ""));
  return out;
}

export const hasCards = (content: string): boolean => content.includes("```yelema-");

/** What the member's choices send back to the Expert, in one message. */
export function choiceAnswer(questions: ChoiceQuestion[], picks: number[]): string {
  return ["Mes choix :", ...questions.map((q, i) => `- ${q.question} ${q.options[picks[i] ?? q.advised] ?? q.options[q.advised]}`)].join("\n");
}

/** The choices already answered, read back from the member's next message (so they hold after a reload). */
export function answeredPicks(questions: ChoiceQuestion[], next: string | null | undefined): number[] | null {
  if (!next || !next.trimStart().startsWith("Mes choix :")) return null;
  const lines = next.split("\n");
  return questions.map((q) => {
    const line = lines.find((l) => l.startsWith(`- ${q.question} `));
    const i = line ? q.options.indexOf(line.slice(q.question.length + 3)) : -1;
    return i >= 0 ? i : q.advised;
  });
}
