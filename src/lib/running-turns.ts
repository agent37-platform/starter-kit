// The member's own bubbles of a turn still running, kept on this device by its response id. A thread
// reopened mid-turn (a reload, another page) reattaches to the stream, which carries only the answer:
// these bring back what the member wrote, until the turn ends and the transcript has it.
export interface KeptUser {
  id: string;
  content: string;
  at?: number;
  files?: string[];
}
export interface RunningTurn {
  sessionId: string;
  sent?: { role: "user"; content: string; at: number };
  users: KeptUser[];
  savedAt: number;
}

const KEY = "yelema:running-turns";
const TTL_MS = 6 * 60 * 60 * 1000;
const MAX = 20;

type Store = Record<string, RunningTurn>;

function read(): Store {
  try {
    const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(KEY);
    const all = raw ? (JSON.parse(raw) as Store) : {};
    const now = Date.now();
    return Object.fromEntries(Object.entries(all).filter(([, t]) => t && now - t.savedAt < TTL_MS));
  } catch {
    return {};
  }
}

function write(all: Store): void {
  try {
    const kept = Object.entries(all).sort(([, a], [, b]) => b.savedAt - a.savedAt).slice(0, MAX);
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(kept)));
  } catch {
    // Storage full or off: a reopened thread waits for the transcript, as before.
  }
}

export function keepRunningTurn(responseId: string, turn: Omit<RunningTurn, "savedAt">): void {
  if (!responseId || !turn.users.length) return;
  write({ ...read(), [responseId]: { ...turn, savedAt: Date.now() } });
}

export function runningTurn(responseId: string, sessionId: string): RunningTurn | null {
  const t = read()[responseId];
  return t && t.sessionId === sessionId ? t : null;
}

export function forgetRunningTurn(responseId: string | null | undefined): void {
  if (!responseId) return;
  const all = read();
  if (!(responseId in all)) return;
  delete all[responseId];
  write(all);
}
