// The agreements experts wait for, across the app (Leslie, 26/11: « dès que tu changes de conversation, tu
// ne le vois plus »). Fed by every place that reads a turn's stream (a chat, a deliverable's « Envoyer », the
// activity provider following a turn nobody shows); listed in the bell until answered or past their time.
// No imports, so `node --test` runs it as is.

export interface PendingApproval {
  requestId: string;
  agentId: string;
  profile: string | null;
  sessionId: string | null;
  responseId: string;
  message: string;
  /** ms since the epoch; past it the instance has refused by itself. */
  expiresAt: number;
  askedAt: number;
  /** What the request offers (`always` only when the engine allows it); absent: once or deny. */
  choices?: readonly ("once" | "always" | "deny")[];
  /** A send parked after its turn (lib/pending-sends): answered on its card in the conversation, not from the bell. */
  sendId?: string;
}

/** One more request; the same one heard twice (chat and provider) is kept once, its newest copy. */
export function addPending(list: readonly PendingApproval[], p: PendingApproval): PendingApproval[] {
  return [p, ...list.filter((x) => x.requestId !== p.requestId)];
}

export function dropPending(list: readonly PendingApproval[], requestId: string): PendingApproval[] {
  return list.some((x) => x.requestId === requestId) ? list.filter((x) => x.requestId !== requestId) : (list as PendingApproval[]);
}

/** The parked sends of one expert, as its list was just read: they replace the ones known before. */
export function replaceHeld(list: readonly PendingApproval[], agentId: string, profile: string | null, held: readonly PendingApproval[]): PendingApproval[] {
  const mine = (x: PendingApproval): boolean => !!x.sendId && x.agentId === agentId && x.profile === profile;
  const before = list.filter(mine);
  if (before.length === held.length && before.every((x, i) => x.requestId === held[i].requestId && x.expiresAt === held[i].expiresAt)) return list as PendingApproval[];
  return [...held, ...list.filter((x) => !mine(x))];
}

/** Those still open, newest first. */
export function openPending(list: readonly PendingApproval[], now = Date.now()): PendingApproval[] {
  return list.filter((x) => x.expiresAt > now).sort((a, b) => b.askedAt - a.askedAt);
}

/** The bell's line: the action the guard names, recipient included, without the e-mail's body. */
export function pendingLine(message: string): string {
  const first = message.trim().split("\n")[0]?.trim() ?? "";
  const line = first || "Une action attend votre accord.";
  return line.length > 140 ? `${line.slice(0, 139)}…` : line;
}

/** A chip of the banner: the guard's line cut short, so that two or three fit side by side. */
export function chipLine(message: string, max = 44): string {
  const line = pendingLine(message);
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line;
}

/** The time left in a chip, in two words: « reste 48 min », « reste 1 h 05 », « reste 6 j », « moins d’une minute ». */
export function shortLeft(expiresAt: number, now: number): { text: string; soon: boolean } | null {
  const ms = expiresAt - now;
  if (!Number.isFinite(ms) || ms <= 0) return null;
  const min = Math.ceil(ms / 60_000);
  if (min >= 24 * 60) return { text: `reste ${Math.floor(min / (24 * 60))} j`, soon: false };
  const text = ms < 60_000 ? "moins d’une minute" : min < 60 ? `reste ${min} min` : `reste ${Math.floor(min / 60)} h${min % 60 ? ` ${String(min % 60).padStart(2, "0")}` : ""}`;
  return { text, soon: ms < 5 * 60_000 };
}

/**
 * The banner shows while one open request is not among those the member closed it on: closing it hides
 * what is there now, a new request brings it back (Leslie, 02/12, option D).
 */
export function stripShown(open: readonly PendingApproval[], dismissed: ReadonlySet<string>): boolean {
  return open.some((x) => !dismissed.has(x.requestId));
}
