// An answer given from « À traiter » closes its item only once the chat has really sent it (the instance named the
// turn): the inbox leaves a note in this tab, the chat spends it. No imports, so `node --test` runs it as is.

export const REPLY_KEY = "yelema.a-traiter.reponses";
/** A note older than this is dropped unspent. */
export const REPLY_MS = 30 * 60_000;
const MAX_NOTES = 10;

export interface ReplyNote {
  agentId: string;
  profile: string;
  itemId: string;
  /** The item's conversation; null: a new one, recognised by the item's title quoted in it. */
  sessionId: string | null;
  title: string;
  decision?: "renvoye";
  note?: string;
  at: number;
}

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function read(store: Store, now: number): ReplyNote[] {
  try {
    const raw = JSON.parse(store.getItem(REPLY_KEY) ?? "[]") as unknown;
    return Array.isArray(raw) ? (raw as ReplyNote[]).filter((n) => n && typeof n.itemId === "string" && typeof n.at === "number" && now - n.at < REPLY_MS) : [];
  } catch {
    return [];
  }
}

/** Left by the inbox as it opens the conversation; the same item noted again replaces its note. */
export function leaveReply(store: Store | null, n: ReplyNote): void {
  if (!store) return;
  try {
    const rest = read(store, n.at).filter((x) => !(x.agentId === n.agentId && x.itemId === n.itemId));
    store.setItem(REPLY_KEY, JSON.stringify([...rest, n].slice(-MAX_NOTES)));
  } catch {
    // No storage: the item stays open until the member closes it.
  }
}

/** The notes a turn just sent answers (same expert; same conversation, or a new one quoting the title): spent. */
export function takeReplies(store: Store | null, sent: { agentId: string; profile: string | null; sessionId: string | null; text: string }, now: number): ReplyNote[] {
  if (!store) return [];
  const notes = read(store, now);
  const hit = (n: ReplyNote) =>
    n.agentId === sent.agentId && n.profile === (sent.profile ?? "default") && (n.sessionId ? n.sessionId === sent.sessionId : sent.text.includes(`« ${n.title} »`));
  const taken = notes.filter(hit);
  try {
    if (taken.length || notes.length) store.setItem(REPLY_KEY, JSON.stringify(notes.filter((n) => !hit(n))));
  } catch {
    return [];
  }
  return taken;
}
