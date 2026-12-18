"use client";

import { leaveReply, takeReplies, type ReplyNote } from "@/lib/a-traiter-reply";

/** Read by the inbox: something it lists was just closed from elsewhere in the tab. */
export const INBOX_EVENT = "yelema:a-traiter";

const tabStore = (): Storage | null => {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage;
  } catch {
    return null;
  }
};

export const noteReply = (n: ReplyNote): void => leaveReply(tabStore(), n);

/** Called once the instance named a turn the member sent: closes the items it answers. Never in the turn's way. */
export async function closeSentReplies(sent: { agentId: string; profile: string | null; sessionId: string | null; text: string }): Promise<void> {
  const notes = takeReplies(tabStore(), sent, Date.now());
  for (const n of notes) {
    const res = await fetch(`/api/agents/${encodeURIComponent(n.agentId)}/a-traiter/${encodeURIComponent(n.itemId)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ profile: n.profile, etat: "traite", ...(n.decision ? { decision: n.decision, note: n.note } : {}) }),
    }).catch(() => null);
    if (!res?.ok) console.error("[a-traiter] answer sent, item not closed", res?.status ?? "network");
  }
  if (notes.length) window.dispatchEvent(new CustomEvent(INBOX_EVENT));
}
