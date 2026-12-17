// Chat rules that do not depend on how a message is shaped: the mobile app keeps a byte copy
// (src/chat/core/rules.ts, checked by its `node scripts/check-chat-core-copy.mjs`). Pure, no imports.

/** A read started before the kept one landed late: it never replaces the newer copy. */
export const isStaleRead = (keptReadAt: number | undefined, startedAt: number): boolean => (keptReadAt ?? 0) > startedAt;

// A steer Hermes did not read comes back as `pending_steer`: the unread messages joined by "\n", always
// the latest ones. Returns how many trailing messages it covers, 0 when it matches none of them.
export function unreadSteerCount(texts: string[], pending: string): number {
  const want = pending.trim();
  for (let n = 1; n <= texts.length; n++) {
    if (texts.slice(-n).map((t) => t.trim()).join("\n") === want) return n;
  }
  return 0;
}
