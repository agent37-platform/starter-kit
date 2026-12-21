import { REASONING_EFFORTS, type ChatSettings, type ReasoningEffort } from "../components/chat/types.ts";

// The member's chat choice as the back office keeps it (`chatSettings` of `/app/me/preferences`). Pure, for `node --test`.

const text = (v: unknown, max: number): v is string | null => v === null || (typeof v === "string" && v.length > 0 && v.length <= max);

/** `null` resets; `undefined` is a malformed value. The back office checks it fully. */
export function parseChatSettings(raw: unknown): ChatSettings | null | undefined {
  if (raw === null) return null;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const { model = null, provider = null, reasoningEffort = null } = raw as Record<string, unknown>;
  if (!text(model, 200) || !text(provider, 100)) return undefined;
  if (reasoningEffort !== null && !REASONING_EFFORTS.includes(reasoningEffort as ReasoningEffort)) return undefined;
  return { model, provider, reasoningEffort: reasoningEffort as ReasoningEffort | null };
}
