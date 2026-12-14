import { cleanReply } from "./chat-errors.ts";
import { kanbanTask } from "./kanban-notice.ts";
import { isSilentOnly } from "./routines.ts";

interface Reply {
  role: string;
  content: string;
  thinking?: string;
  tools?: readonly unknown[];
  approvals?: readonly unknown[];
  files?: readonly string[];
}

/** A finished reply the chat does not show: nothing to read (a silent turn, tags only) or only [SILENT] / NO_REPLY. */
export function isHiddenReply(m: Reply, live: boolean, routineThread: boolean): boolean {
  if (m.role === "user" || live || kanbanTask(m.content ?? "") || m.approvals?.length || m.files?.length) return false;
  const silent = !routineThread && isSilentOnly(m.content ?? "");
  return silent || (!m.thinking && !m.tools?.length && !cleanReply(m.content ?? "").trim());
}
