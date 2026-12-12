// Shared client-side types for the web Chat tab.

import type { ApprovalRequest } from "@/lib/approval";
import type { TurnStatus } from "@/lib/turn-status";

export type ToolStatus = "running" | "completed" | "error";

export interface ToolEvent {
  tool: string;
  status: ToolStatus;
  /** What the expert is doing, in plain French (lib/tool-steps). */
  phrase: string;
  /** Announced while the model writes the call; replaced by its start. */
  generating?: boolean;
  durationMs?: number;
}

// A file that rode along with a user turn, shown as a chip in the sent message bubble.
// `path` is the instance path passed to the turn's `files`; `name` is the original filename.
export interface MessageAttachment {
  name: string;
  path: string;
  isImage: boolean;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  thinking?: string;
  tools?: ToolEvent[];
  attachments?: MessageAttachment[];
  /** When it was written (ms): the transcript's time, or when a live turn started. */
  at?: number;
  /** Sent while the expert was still answering: waits its turn in the thread's queue. */
  queued?: boolean;
  /** Added to the reply in progress (steer): part of that reply, not a new question. */
  steered?: boolean;
  /** The deliverables this reply's own turn wrote (home-relative), as the runtime's history reports them. */
  files?: string[];
  /** The runtime is summarising the conversation, grown too long, before it answers (live only). */
  compacting?: boolean;
  /** What the turn waits on, said by the runtime (`response.status`: quota, retry, nothing yet); live only. */
  status?: TurnStatus;
  /** Approvals the expert asked for during this reply's turn (live only: the transcript does not keep them). */
  approvals?: ApprovalRequest[];
  /** What the expert wrote before each tool of the turn, kept on screen while it works (live only): the reply
   * never vanishes mid-turn (Leslie, 23/11 : « c'est comme si elle disparaissait »). The final reply replaces it. */
  said?: string[];
}

export interface ModelOption {
  id: string;
  label: string;
  provider: string;
}

export interface ModelGroup {
  provider: string;
  models: ModelOption[];
}

// Case-insensitive provider equality. The gateway reports default_provider with different casing
// than the per-model provider (e.g. "custom:Agent37" vs "custom:agent37"), so matching a model to
// the default — or to the (model, provider) selection — must compare loosely.
export function sameProvider(a: string | null | undefined, b: string | null | undefined): boolean {
  return !!a && !!b && a.toLowerCase() === b.toLowerCase();
}

// Find a model across the provider groups (null id => agent default => no match). When a provider
// is given it must match too (case-insensitively) — distinct providers can expose the same model
// id, so id alone is not a unique selector.
export function findModel(
  groups: ModelGroup[],
  id: string | null,
  provider?: string | null
): ModelOption | undefined {
  if (!id) return undefined;
  for (const g of groups) {
    const m = g.models.find((m) => m.id === id && (provider == null || sameProvider(m.provider, provider)));
    if (m) return m;
  }
  return undefined;
}

// Human-friendly provider names for the model menu's section headers. The metered gateway
// reports `custom:agent37`; BYO / multi-model agents report bare slugs like `anthropic` / `openai`.
const PROVIDER_LABELS: Record<string, string> = {
  anthropic: "Anthropic",
  openai: "OpenAI",
  google: "Google",
  "google-vertex": "Google Vertex",
  xai: "xAI",
  mistral: "Mistral",
  meta: "Meta",
  deepseek: "DeepSeek",
  cohere: "Cohere",
  groq: "Groq",
  perplexity: "Perplexity",
  openrouter: "OpenRouter",
  azure: "Azure",
  bedrock: "Bedrock",
};

// Pretty section label for a provider id: drop any `custom:` prefix and title-case the rest
// (so `custom:agent37` -> "Agent37"); known providers keep their canonical casing (OpenAI, xAI…).
export function prettyProvider(provider: string): string {
  const key = provider.replace(/^custom:/i, "").toLowerCase();
  if (PROVIDER_LABELS[key]) return PROVIDER_LABELS[key];
  const titled = key
    .split(/[\s_/-]+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(" ");
  return titled || "Autre";
}

// The metered gateway labels its single model "default"; surface it as "Par défaut". Real model
// labels ("Claude Sonnet 4.5", "GPT-5.2") are already display-ready and pass through unchanged.
export function prettyModelLabel(label: string): string {
  return label.toLowerCase() === "default" ? "Par défaut" : label;
}

// Agent37's reasoning_effort enum (POST /v1/responses). null => use the agent's default.
export const REASONING_EFFORTS = ["none", "minimal", "low", "medium", "high", "xhigh"] as const;
export type ReasoningEffort = (typeof REASONING_EFFORTS)[number];

export const REASONING_LABELS: Record<ReasoningEffort, string> = {
  none: "Aucun",
  minimal: "Minimal",
  low: "Faible",
  medium: "Moyen",
  high: "Élevé",
  xhigh: "Très élevé",
};

// Composer selection. null fields mean "use the agent default" (param omitted on send).
export interface ChatSettings {
  model: string | null;
  provider: string | null;
  reasoningEffort: ReasoningEffort | null;
}

let counter = 0;
// Monotonic-ish client id for optimistic messages / pending files.
export function uid(prefix = "c"): string {
  counter += 1;
  return `${prefix}${Date.now().toString(36)}${counter.toString(36)}`;
}

// One conversation in the Chat tab's thread rail. The Agent37 Agents API (GET /v1/sessions) is
// the source of truth for the list + ordering; the sessions route resolves `title` as the
// server-side title (when set, e.g. via rename) or the session's first-message preview.
export interface ChatSession {
  session_id: string;
  title: string | null;
  // When it was last active (seconds or milliseconds, as Hermes reports it), for the rail's
  // Aujourd'hui / Hier / … groups.
  last_active: number;
  // The routine this conversation is a run of, or null/absent for one a person started.
  routine?: string | null;
  // A background task's own conversation (the worker side of a kanban task): filed under Routines with the
  // layers icon, never in « Tout » (Leslie, 23/11: « ça crée une nouvelle convo à chaque update »).
  background?: boolean;
  /** A task another Expert handed over, its latest run: shown in « Tout » with the others (Leslie, 12/12). */
  handed?: boolean;
}
