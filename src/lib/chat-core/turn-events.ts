// What one event of a turn's stream does to the reply in progress. No network, no React, no clock:
// the caller sends, times and shows. Approvals and `response.created` stay with the caller (they act).

import { expireOpen } from "../approval.ts";
import { finalReply, maskLive } from "../turn-reply.ts";
import { toolPhrase } from "../tool-steps.ts";
import { parseTurnStatus, type TurnStatus } from "../turn-status.ts";
import type { ChatMessage, ToolEvent, ToolStatus } from "../../components/chat/types.ts";

export interface TurnStream {
  assistant: ChatMessage;
  /** The reply as written since the last tool, unmasked: what is shown is always maskLive of all of it. */
  live: string;
  /** The text written before each tool: a step, taken out of the final reply. */
  narration: string[];
  /** The parts already frozen above a message added mid-reply. */
  earlier: readonly ChatMessage[];
  /** The state standing when the turn fails: a spent quota says why, rather than the generic sentence. */
  lastStatus: TurnStatus | null;
}

export interface TurnStep extends TurnStream {
  terminal?: "completed" | "failed";
  /** The instance's own reason on `response.failed` (technical, English: never shown as is). */
  failure?: string;
  /** Steers the engine left unread, on `response.completed`. */
  pendingSteer?: string;
}

const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);

// A call the model is still writing is replaced by its start, which carries the arguments.
function openTool(tools: ToolEvent[] | undefined, call: ToolEvent): ToolEvent[] {
  const list = tools ?? [];
  const last = list[list.length - 1];
  if (last?.generating && last.tool === call.tool) return [...list.slice(0, -1), call];
  return [...list, call];
}

function closeTool(tools: ToolEvent[] | undefined, name: string, status: ToolStatus, durationMs?: number): ToolEvent[] {
  const next = [...(tools ?? [])];
  for (let i = next.length - 1; i >= 0; i--) {
    if (next[i].tool === name && next[i].status === "running") {
      next[i] = { ...next[i], status, durationMs };
      return next;
    }
  }
  return next;
}

export function applyTurnEvent(s: TurnStream, event: string, data: Record<string, unknown>): TurnStep {
  const m = s.assistant;
  switch (event) {
    case "response.reasoning.delta": {
      const t = str(data.text);
      return t ? { ...s, assistant: { ...m, thinking: (m.thinking ?? "") + t } } : s;
    }
    case "response.output_text.delta": {
      const t = str(data.text);
      if (!t) return s;
      const live = s.live + t;
      return { ...s, live, lastStatus: null, assistant: { ...m, compacting: false, status: undefined, content: maskLive(live) } };
    }
    case "response.tool_call.generating":
    case "response.tool_call.started": {
      const tool = str(data.tool) ?? "tool";
      const args = data.arguments && typeof data.arguments === "object" ? (data.arguments as Record<string, unknown>) : undefined;
      // The text before a tool stays on screen as a step (`said`) and leaves the final reply.
      const said = m.content.trim();
      const call: ToolEvent = { tool, status: "running", phrase: toolPhrase(tool, args), generating: event === "response.tool_call.generating" };
      return {
        ...s,
        live: "",
        lastStatus: null,
        narration: said ? [...s.narration, said] : s.narration,
        assistant: { ...m, compacting: false, status: undefined, content: "", said: said ? [...(m.said ?? []), said] : m.said, tools: openTool(m.tools, call) },
      };
    }
    case "response.tool_call.completed":
      return { ...s, assistant: { ...m, tools: closeTool(m.tools, str(data.tool) ?? "tool", "completed", typeof data.duration_ms === "number" ? data.duration_ms : undefined) } };
    case "response.tool_call.failed":
      return { ...s, assistant: { ...m, tools: closeTool(m.tools, str(data.tool) ?? "tool", "error") } };
    case "response.compaction.started":
      return { ...s, assistant: { ...m, compacting: true, status: undefined } };
    case "response.compaction.completed":
      return { ...s, assistant: { ...m, compacting: false } };
    case "response.status": {
      const status = parseTurnStatus(data);
      return status ? { ...s, lastStatus: status, assistant: { ...m, status } } : s;
    }
    case "response.completed": {
      const final = str(data.output_text);
      // After a split the final text may be the part already shown above the added message: not twice.
      const shownBefore = s.earlier.filter((e) => e.role === "assistant").map((e) => e.content.trim());
      const reply = final ? finalReply(final, s.narration) : null;
      const content = reply != null && shownBefore.includes(reply.trim()) ? "" : reply;
      const assistant = { ...m, compacting: false, status: undefined, said: undefined, ...(content != null ? { content } : {}) };
      return { ...s, assistant, terminal: "completed", pendingSteer: str(data.pending_steer) ?? "" };
    }
    case "response.failed": {
      const err = data.error as { message?: string } | undefined;
      return { ...s, assistant: { ...m, compacting: false, status: undefined }, terminal: "failed", failure: err?.message };
    }
    default:
      return s;
  }
}

/** The bubble once the stream is over, whatever ended it: spinners swept, open approvals expired, failure inside. */
export function settleAssistant(m: ChatMessage, streamError: string | null): ChatMessage {
  return {
    ...m,
    content: m.content || (streamError ? `_${streamError}_` : ""),
    compacting: false,
    status: undefined,
    tools: (m.tools ?? []).map((t) => (t.status === "running" ? { ...t, status: "completed" as const } : t)),
    approvals: expireOpen(m.approvals),
  };
}
