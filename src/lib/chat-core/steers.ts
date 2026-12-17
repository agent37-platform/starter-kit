// Messages slipped into a running reply (steers) that the engine did not read: they lead the next turn.

import { unreadSteerCount } from "./rules.ts";
import { uid, type ChatMessage } from "../../components/chat/types.ts";

export interface Queued<S> {
  user: ChatMessage;
  settings: S;
}

/** Their own bubbles when they match the engine's leftover, else one bubble with its text. Takes them out of `steered`. */
export function takeUnread<S>(steered: Queued<S>[], pending: string, emptySettings: S): Queued<S>[] {
  const n = unreadSteerCount(steered.map((q) => q.user.content), pending);
  if (n) return steered.splice(-n);
  const settings = steered[steered.length - 1]?.settings ?? emptySettings;
  return [{ user: { id: uid("u"), role: "user", content: pending.trim() }, settings }];
}
