"use client";

import { apiFetch } from "@/lib/api";
import { sessionPath } from "@/lib/api-paths";
import { profileQuery } from "@/lib/profile-id";
import { passAnswer } from "@/lib/updates";
import type { SessionDetail } from "@/lib/types";

/** A thread's last answer and its name: what a proposal's notification says it brings up, and under which title. */
export async function lastAnswer(agentId: string, profile: string | null, sessionId: string): Promise<{ text: string; title: string | null }> {
  const res = await apiFetch<SessionDetail>(sessionPath(agentId, sessionId, profileQuery(profile)));
  const text = [...(res.history ?? [])].reverse().find((m) => m.role === "assistant" && m.content.trim())?.content ?? "";
  return { text, title: (res as { title?: string | null }).title ?? null };
}

/** What a routine pass brought up, as it said it: later replies in its conversation do not change it. */
export async function passText(agentId: string, profile: string | null, sessionId: string): Promise<string> {
  const res = await apiFetch<SessionDetail>(sessionPath(agentId, sessionId, profileQuery(profile)));
  return passAnswer(res.history ?? []);
}
