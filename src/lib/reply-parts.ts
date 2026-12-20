// The choices a finished reply ends on (« A) …, B) … » or « 1. …, 2. … »), answered in one click, read
// from the text itself so they also hold after a reload.
// Anything that does not clearly match stays plain text: a reply is never rewritten by a guess.

export interface ReplyChoice {
  /** « A »… or « 1 »…, as the expert wrote it. */
  letter: string;
  label: string;
  /** Marked « (par défaut) » or « (recommandé) » by the expert. */
  isDefault: boolean;
  /** The expert's own word for it, shown on the button: « par défaut » or « recommandé ». */
  mark?: string;
}

export interface ReplyParts {
  /** The text to show when the choices are buttons: without them. */
  body: string;
  /** The text to show when they are not (an older question): the choices stay written. */
  text: string;
  choices: ReplyChoice[];
  /** The line under the choices (« Sans réponse, je pars sur A à 15 h »). */
  choicesNote: string | null;
  /** Several choices go together (« plusieurs choix possibles », « coche… ») : boxes to tick, then Valider (19/12). */
  choicesMulti?: boolean;
}

// « Lesquels ? (plusieurs choix possibles) », « coche ce qui s'applique », « un ou plusieurs » : several answers at once.
const MULTI = /(?<![\p{L}])(plusieurs|lesquel(le)?s|tous ceux|toutes celles|coche[sz]?|cochez|cumul\p{L}*|[àa] la fois|several|multiple|all that apply)(?![\p{L}])/iu;

const OPTION = /^\s*(?:[-*•]\s+)?(?:\*\*|__)?([A-F]|[1-9])(?:\*\*|__)?\s*(?:[).:–—-]|\s:)\s*(?:\*\*|__)?\s*(\S.*)$/;
// « (par défaut) » or « (recommandé) », at the end or before a « : » that explains the option.
// The packs' older « ⭐ » says the same (hermes-experts, onboarding cards).
const DEFAULT_MARK = /\s*(?:[([]?\s*(?:par défaut|recommandée?)\s*[)\]]?|⭐\uFE0F?)\s*[.,]?\s*(?=$|:)/i;
// An option often explains itself after « : » (Yélé, 06/11: 105 signs, its choices stayed text).
const MAX_LABEL = 180;
const MAX_NOTE = 140;

const plain = (s: string) => s.replace(/\*\*|__/g, "").replace(/^_(.*)_$/, "$1").trim();
const unclosedFence = (lines: string[]) => lines.filter((l) => l.trimStart().startsWith("```")).length % 2 === 1;

function trimEnd(lines: string[]): string[] {
  const out = [...lines];
  while (out.length && !out[out.length - 1].trim()) out.pop();
  return out;
}

export function replyParts(text: string): ReplyParts {
  const lines = trimEnd(text.split("\n"));
  const written = lines.join("\n");
  const choices = readChoices(lines);
  if (!choices) return { body: written, text: written, choices: [], choicesNote: null };
  return { body: trimEnd(lines.slice(0, choices.start)).join("\n"), text: written, choices: choices.items, choicesNote: choices.note, choicesMulti: choices.multi };
}

const CHOICE_WORDS = /\b(quel(le)?s?|lequel|laquelle|lesquel(le)?s|pr[ée]f[ée]r|choisi|choix|voulez|veux|souhait|option|on part sur|which|prefer|choose|want)/i;

function readChoices(lines: string[]): { items: ReplyChoice[]; note: string | null; start: number; multi: boolean } | null {
  // One short line may follow the options.
  let end = lines.length;
  let note: string | null = null;
  const last = lines[end - 1];
  if (last !== undefined && !OPTION.test(last)) {
    if (last.length > MAX_NOTE) return null;
    note = plain(last);
    end = trimEnd(lines.slice(0, end - 1)).length;
  }

  // Up from the end, the options, in order and without a gap in the letters.
  const found: { letter: string; label: string; line: number }[] = [];
  let i = end - 1;
  for (; i >= 0; i--) {
    if (!lines[i].trim()) continue;
    const m = lines[i].match(OPTION);
    if (!m) break;
    found.unshift({ letter: m[1], label: plain(m[2]), line: i });
  }
  if (found.length < 2) return null;
  // One series, in order from its start: A, B, C… or 1, 2, 3…
  const nth = (k: number) => (/\d/.test(found[0].letter) ? String(k + 1) : String.fromCharCode(65 + k));
  if (found.some((f, k) => f.letter !== nth(k) || f.label.length > MAX_LABEL || !f.label)) return null;

  // They answer something: the line above asks, or announces them. A plan written as « A) … » does not.
  if (i < 0) return null;
  const asking = plain(lines[i]);
  // « : » seul annonce aussi une liste d'étapes : il faut une tournure de choix, ou une question sous les options.
  // « Pour qui ? (plusieurs choix possibles) » : une parenthèse après le point d'interrogation pose aussi la question.
  const asks = /\?(\s*\([^)]{1,60}\))?$/.test(asking) || (/:$/.test(asking) && (CHOICE_WORDS.test(asking) || /\?/.test(note ?? "")));
  if (!asks) return null;
  if (unclosedFence(lines.slice(0, found[0].line))) return null;

  // « Répondez par une lettre » says what the buttons now do: not repeated under them.
  if (note && /^r[ée]pond(ez|s)\s+(par|avec)\s+(une|la)\s+lettre/i.test(note)) note = null;
  return {
    items: found.map((f) => ({ letter: f.letter, label: f.label.replace(DEFAULT_MARK, "").replace(/(\S):\s/, "$1 : ").trim(), isDefault: DEFAULT_MARK.test(f.label), mark: markOf(f.label) })),
    note,
    start: found[0].line,
    multi: MULTI.test(asking) || MULTI.test(note ?? ""),
  };
}

function markOf(label: string): string | undefined {
  const m = label.match(/(par défaut|recommandée?)/i);
  if (m) return m[1].toLowerCase();
  return label.includes("⭐") ? "recommandé" : undefined;
}

/** Past this many choices, the buttons give way to a list (Leslie, 23/11: « des drop-down dynamiques »). */
export const MAX_CHOICE_BUTTONS = 4;

/** What the member's click sends: the letter for the expert, the words for whoever reads the thread. */
export const choiceMessage = (c: ReplyChoice) => `${c.letter} : ${c.label}`;
/** Several ticked choices in one answer: « A et C : Les entreprises ; L’État ». */
export const choicesMessage = (cs: ReplyChoice[]) =>
  cs.length === 1 ? choiceMessage(cs[0]) : `${cs.slice(0, -1).map((c) => c.letter).join(", ")} et ${cs.at(-1)!.letter} : ${cs.map((c) => c.label).join(" ; ")}`;
