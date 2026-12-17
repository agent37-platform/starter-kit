// Messages sent while an expert answers are steered into its turn; those it cannot take go out together
// as ONE next turn, in order, their files merged (each keeps its own bubble and chips). Pure, for `node --test`.

import { maskLive } from "./turn-reply.ts";

export const FOLLOW_UP_HEADER = "Compléments envoyés pendant ta réponse :";

export interface QueuedInput {
  text: string;
  files: string[];
}

export function batchQueued(items: QueuedInput[]): QueuedInput {
  const texts = items.map((i) => i.text.trim()).filter(Boolean);
  const text = items.length > 1 && texts.length > 0 ? [FOLLOW_UP_HEADER, ...texts].join("\n\n") : (texts[0] ?? "");
  return { text, files: [...new Set(items.flatMap((i) => i.files))] };
}

const STEER_OPEN = "[OUT-OF-BAND USER MESSAGE";
const STEER_CLOSE = "[/OUT-OF-BAND USER MESSAGE]";

/** A message the user added to a reply in progress, as Hermes stores it. */
export const isSteer = (content: string): boolean => content.trim().startsWith(STEER_OPEN);

// A steer read mid-turn is stored by Hermes inside its marker: show only what the user wrote.
export function steerText(content: string): string {
  const c = content.trim();
  if (!c.startsWith(STEER_OPEN) || !c.endsWith(STEER_CLOSE)) return content;
  const start = c.indexOf("\n");
  return start < 0 ? content : c.slice(start + 1, -STEER_CLOSE.length).trim();
}

/** `item` placed just before the bubble `beforeId` (a reply in progress), else at the end. */
export function insertBefore<T extends { id: string }>(list: readonly T[], beforeId: string, item: T): T[] {
  const i = list.findIndex((m) => m.id === beforeId);
  return i < 0 ? [...list, item] : [...list.slice(0, i), item, ...list.slice(i)];
}

/** The steers still waiting for their turn to be named, taken out of it: on any end of that turn (named or not,
 *  failed, refused as busy) they go elsewhere — the next turn, or the running one joined — never nowhere. */
export function takeWaiting<T>(run: { waiting?: T[]; steered: T[] }): T[] {
  const waiting = run.waiting?.splice(0) ?? [];
  if (waiting.length) run.steered = run.steered.filter((q) => !waiting.includes(q));
  return waiting;
}

/** A reply in progress, as far as the split needs it. */
export interface ReplyPart {
  id: string;
  content: string;
  status?: unknown;
  compacting?: boolean;
  said?: string[];
  tools?: { status: string }[];
  approvals?: { state: string }[];
}

/** Whether a reply in progress already shows something: text, a step or a tool. */
export function hasWritten(m: ReplyPart): boolean {
  return Boolean(m.content.trim() || m.said?.length || m.tools?.length);
}

// A sentence or line end (closing quotes and brackets kept with it), then the spaces after it.
const SENTENCE_BREAK = /[.!?…](?:\s?["'»”’)\]])*\s+|\n\s*/g;
// The text ends on a sentence's end, not on a number being written (« 3. » may become « 3.5 »).
const ENDS_SENTENCE = /[^\d\s][.!?…](?:\s?["'»”’)\]])*$/;

/** Where a reply being written may be cut without breaking a sentence: after its last sentence or line, else
 *  after its last whole word; the whole text when it has neither. */
export function sentenceCut(text: string): number {
  if (ENDS_SENTENCE.test(text)) return text.length;
  let cut = -1;
  for (const m of text.matchAll(SENTENCE_BREAK)) cut = m.index + m[0].length;
  if (cut > 0) return cut;
  const word = text.search(/\s+\S*$/);
  return word > 0 ? word + (/\s+/.exec(text.slice(word))?.[0].length ?? 0) : text.length;
}

/** A message added during a reply that has written something (Leslie B, 08/12): what is written stays up to its
 *  last whole sentence, the message follows, and the reply goes on below it from there. `raw` is the unmasked text
 *  written since the last tool (`m.content` is its mask); `tail` is what the new part's text goes on from. Running
 *  tools and open cards move to the new part. */
export function splitReply<T extends ReplyPart>(m: T, nextId: string, raw: string = m.content): { frozen: T; next: T; tail: string } {
  const running = (t: { status: string }) => t.status === "running";
  const open = (a: { state: string }) => a.state === "pending" || a.state === "sending";
  const at = sentenceCut(raw);
  const tail = raw.slice(at);
  const frozen = { ...m, content: maskLive(raw.slice(0, at)).trimEnd(), status: undefined, compacting: false, tools: m.tools?.filter((t) => !running(t)), approvals: m.approvals?.filter((a) => !open(a)) };
  const moved = m.approvals?.filter(open);
  const next = { ...m, id: nextId, content: maskLive(tail), said: undefined, tools: m.tools?.filter(running) ?? [], approvals: moved?.length ? moved : undefined };
  return { frozen, next, tail };
}

/** The list once a reply is split: `oldId` becomes `frozen`, followed by the message and the new part. */
export function placeSplit<T extends { id: string }>(list: readonly T[], oldId: string, frozen: T, added: T, next: T): T[] {
  const rest = list.filter((m) => m.id !== added.id && m.id !== next.id);
  const i = rest.findIndex((m) => m.id === oldId);
  return i < 0 ? [...rest, added, next] : [...rest.slice(0, i), frozen, added, next, ...rest.slice(i + 1)];
}
