import type { DriveFile } from "./drive-links.ts";
import type { CallRecord } from "./voice.ts";

// The conversation of a call (Leslie, 20/11, option A): its first message is the transcript handed to the
// expert; the chat shows instead the call, its summary and what was delivered. No `@/` imports: tested.

/** The call of this conversation: the one whose session it is, else the one that began within 10 min of the transcript's time. */
export function pickCall(calls: readonly CallRecord[], sessionId: string | null, start: number | null): CallRecord | null {
  const own = sessionId ? calls.find((c) => c.id === sessionId) : undefined;
  if (own) return own;
  if (start == null) return null;
  let best: CallRecord | null = null;
  let gap = 10 * 60_000;
  for (const c of calls) {
    const d = Math.abs(Date.parse(c.startedAt) - start);
    if (d <= gap) {
      best = c;
      gap = d;
    }
  }
  return best;
}

/** Live after the call, the expert keeps working on what was asked: its files of the call and the quarter of an hour after. */
const AFTER_MS = 15 * 60_000;

/**
 * The files of the expert's folder written during the call and after it, newest first: paths. What the
 * expert delivers after the call belongs to it too (Leslie, 01/12): up to the conversation's last reply
 * (`after`) when it came later, and a quarter of an hour in any case.
 */
export function callFiles(listing: readonly DriveFile[], start: number, end: number | null, after: number | null = null): string[] {
  const until = Math.max(end ?? start + 2 * 3_600_000, after ?? 0) + AFTER_MS;
  return listing
    .filter((f) => f.type !== "directory" && !f.hidden && f.modified >= start - 60_000 && f.modified <= until)
    .sort((a, b) => b.modified - a.modified)
    .map((f) => f.path);
}

/** A call lasts minutes, never days: a length the back office got wrong (an end never written) is not shown. */
export function plausibleDuration(seconds: number | null | undefined): number | null {
  return typeof seconds === "number" && Number.isFinite(seconds) && seconds >= 0 && seconds <= 6 * 3600 ? Math.round(seconds) : null;
}

// Labels that title a part of the expert's summary text, never a line of the summary itself.
const LABEL = /^\s*(?:[-•*]\s*)?\**\s*(sujet|r[ée]sum[ée]|transcription|points? cl[ée]s|d[ée]cisions?|prochaines? [ée]tapes?)\s*\**\s*:?\s*\**\s*$/i;

// « Suite : oui » : said by the expert to the back office (is there work left to do?), never a line of the summary.
const FOLLOW_UP = /^\s*(?:[-•*]\s*)?\**\s*suite\s*\**\s*:\s*\**\s*[«"]?\s*(?:oui|non)\b/i;

/** The summary's lines without the part titles (« Transcription : », « Résumé : ») the back office kept as lines. */
export function summaryLines(lines: readonly string[]): string[] {
  return lines.map((l) => l.trim()).filter((l) => l && !LABEL.test(l) && !/^\s*(?:[-•*]\s*)?transcription\s*:/i.test(l) && !FOLLOW_UP.test(l));
}

/**
 * The expert's reply that wrote the call's subject and summary from its transcript (calls before 20/11):
 * « Sujet : … Résumé : … Transcription : … ». The card shows its subject and summary; the reply itself,
 * and the raw transcript it repeats, are not shown. Null for any other reply.
 */
export function callEcho(content: string): { subject: string | null; summary: string[] } | null {
  const text = content.replace(/\r/g, "");
  if (!/^\s*\**\s*sujet\s*\**\s*:/i.test(text) || !/(^|\n)\s*\**\s*(r[ée]sum[ée]|transcription)\s*\**\s*:/i.test(text)) return null;
  const subject = /^\s*\**\s*sujet\s*\**\s*:\s*\**\s*(.+)$/im.exec(text)?.[1]?.replace(/\*+$/, "").trim() || null;
  const body = text.split(/\n\s*\**\s*transcription\s*\**\s*:/i)[0];
  const part = body.split(/\n\s*\**\s*r[ée]sum[ée]\s*\**\s*:\s*\**\s*\n?/i)[1] ?? "";
  const summary = summaryLines(part.split("\n").map((l) => l.replace(/^\s*[-•*]\s+/, "")));
  return { subject, summary };
}
