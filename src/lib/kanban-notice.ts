// The wake turn Hermes posts in a coordinator's conversation when a task she handed over changes state
// (gateway/kanban_watchers_notifier.py, locale key gateway.kanban.wake.message — English in every locale).
// It is stored as a user message: shown here as a status line, in French, never as the user's words.

const WAKE_RE = /^\[kanban\] Task (t_[0-9a-z]+) ([^\n]*?)\.\nTitle: ([^\n]*)\nAssignee: @([^\n]*)/;

const VERBS: [RegExp, string][] = [
  [/^completed/, "a terminé"],
  [/^handed off for review/, "a rendu pour relecture"],
  [/^blocked|^review requested changes|^routed to triage/, "est bloqué sur"],
  [/^gave up/, "n’a pas pu terminer"],
  [/^crashed|^timed out/, "a été interrompu sur (nouvel essai en cours)"],
];

/** Where a handed-over task stands, as the member reads it on the task card. */
export type TaskState = "todo" | "running" | "review" | "blocked" | "done" | "failed";

const WAKE_STATES: [RegExp, TaskState][] = [
  [/^completed/, "done"],
  [/^handed off for review/, "review"],
  [/^blocked|^review requested changes|^routed to triage/, "blocked"],
  [/^gave up/, "failed"],
];

export interface KanbanNotice {
  taskId: string;
  title: string;
  /** The assignee's display name (profile id, first letter up). */
  who: string;
  /** French verb phrase for the state. */
  verb: string;
  state: TaskState;
  /** The worker's handoff summary (« Result: … »), when the engine passed one. */
  result: string | null;
  /** The assignee's profile id as the engine wrote it (sacri__djeneba), to read the task's live state. */
  assignee: string | null;
}

// The assignee's profile id (« @sacri__djeneba » → « sacri__djeneba »), or null when nobody is assigned.
const profileOf = (assignee: string): string | null => {
  const a = assignee.trim().replace(/^@/, "");
  return /^[a-z0-9][a-z0-9_-]*$/i.test(a) ? a : null;
};

const displayName = (assignee: string): string | null => {
  // A profile id is « client__expert » (sacri__alma): the expert's part only.
  const a = assignee.trim().replace(/^@/, "").split("__").pop() ?? "";
  return !a || a.startsWith("(") ? null : a.replace(/^./, (c) => c.toUpperCase());
};

export function kanbanNotice(content: string): KanbanNotice | null {
  const m = WAKE_RE.exec(content);
  if (!m) return null;
  const [, taskId, status, title, assignee] = m;
  const verb = VERBS.find(([re]) => re.test(status))?.[1] ?? "a fait avancer";
  const state = WAKE_STATES.find(([re]) => re.test(status))?.[1] ?? "running";
  const result = /^Result: (.+)$/m.exec(content)?.[1]?.trim().slice(0, 240) || null;
  return { taskId, title: title.trim().slice(0, 160), who: displayName(assignee) ?? "L’Expert", verb, state, result, assignee: profileOf(assignee) };
}

// The task sheet Hermes renders for a worker (hermes_cli/kanban_db.py build_worker_context: « # Kanban task t_…: title »,
// Assignee, Status, Workspace, then ## Body, ## Attachments…). The tools hand it back to the expert (kanban_show), and it
// reached the chat as is: « # Kanban task … key … status running, workspace … » (Leslie, 04/12: « pas ouf »). The member
// sees a task card instead; the sheet itself never shows.
const SHEET_HEAD = /^#\s*Kanban task (t_[0-9a-z]+):[ \t]*(.*)$/im;
const SHEET_FIELD = /^(Assignee|Status|Tenant|Workspace|Max runtime|Terminal timeout|Branch|Board|Priority|Idempotency key|Key):/i;
const SHEET_SECTIONS = /^##\s*(Body|Attachments|Prior attempts|Parent task results|Recent work by|Comment thread)\b/i;

const SHEET_STATES: Record<string, TaskState> = {
  triage: "todo", todo: "todo", scheduled: "todo", ready: "todo",
  running: "running", review: "review", blocked: "blocked", done: "done", archived: "done",
};

export interface KanbanTask {
  taskId: string;
  title: string;
  /** Who works on it (display name), or null when nobody is assigned yet. */
  who: string | null;
  state: TaskState;
  /** First line of the task's brief, when it has one. */
  detail: string | null;
  /** The assignee's profile id, to read the task's live state. */
  assignee: string | null;
}

/** The [start, end) line range of the task sheet in the text, or null. */
function sheetRange(lines: string[]): [number, number] | null {
  const start = lines.findIndex((l) => SHEET_HEAD.test(l.trim()));
  if (start < 0) return null;
  let i = start + 1;
  let section = false;
  const seen = new Set<string>();
  const sectionOf = (l: string) => SHEET_SECTIONS.exec(l)?.[1].toLowerCase();
  for (; i < lines.length; i++) {
    const l = lines[i].trim();
    if (/^#{1,2}\s/.test(l)) {
      const name = sectionOf(l);
      if (name && !seen.has(name)) { seen.add(name); section = true; continue; }
      break;
    }
    if (!l) {
      // A blank line ends a section's text: what follows belongs to the sheet only if it is another section or a
      // field. Otherwise it is what the expert wrote after the sheet, and it stays (Sélim, revue #247).
      // A brief in several paragraphs is still the sheet when another of its sections comes further down (« ## Recent
      // work by » under a long « ## Body »), before the next sheet and not one it already had.
      const next = lines.slice(i + 1).find((x) => x.trim())?.trim() ?? "";
      const rest = lines.slice(i + 1);
      const nextHead = rest.findIndex((x) => SHEET_HEAD.test(x.trim()));
      const moreSheet = rest.slice(0, nextHead < 0 ? undefined : nextHead).some((x) => {
        const name = sectionOf(x.trim());
        return Boolean(name && !seen.has(name));
      });
      if (section && next && !SHEET_SECTIONS.test(next) && !SHEET_FIELD.test(next) && !moreSheet) break;
      continue;
    }
    if (section || SHEET_FIELD.test(l)) continue;
    break;
  }
  while (i > start + 1 && !lines[i - 1].trim()) i--;
  return [start, i];
}

/** The task a pasted task sheet describes, or null when the text has none. */
export function kanbanTask(content: string): KanbanTask | null {
  const lines = content.split("\n");
  const range = sheetRange(lines);
  if (!range) return null;
  const sheet = lines.slice(range[0], range[1]);
  const [, taskId, title] = SHEET_HEAD.exec(sheet[0].trim())!;
  const field = (name: string) => sheet.find((l) => new RegExp(`^${name}:`, "i").test(l.trim()))?.trim().replace(/^[^:]+:\s*/, "") ?? "";
  const body = sheet.findIndex((l) => /^##\s*Body\b/i.test(l.trim()));
  const detail = body < 0 ? null : sheet.slice(body + 1).find((l) => l.trim() && !/^#/.test(l.trim()))?.trim().slice(0, 200) ?? null;
  return {
    taskId,
    title: title.trim().slice(0, 160) || "Tâche",
    who: displayName(field("Assignee")),
    state: SHEET_STATES[field("Status").toLowerCase()] ?? "todo",
    detail,
    assignee: profileOf(field("Assignee")),
  };
}

/** A task's state as the engine's board names it (`statut` of /api/taches), or null when unknown. */
export function taskStateOf(statut: string | null | undefined): TaskState | null {
  return SHEET_STATES[(statut ?? "").toLowerCase()] ?? null;
}

// A worker's conversation opens on the sheet (Hermes's first turn starts with its head): the head must lead the text,
// so a message that quotes or mentions a sheet further down is not a task.
const OPENING_HEAD = /^\s*#\s*Kanban task (t_[0-9a-z]+):[ \t]*([^\n]*)/i;

/** The task whose sheet opens the text (id + title), or null when the text does not start with one. */
export function kanbanTaskOpening(content: string): Pick<KanbanTask, "taskId" | "title"> | null {
  const m = OPENING_HEAD.exec(content);
  return m ? { taskId: m[1], title: m[2].trim().slice(0, 160) || "Tâche" } : null;
}

/** The text without the task sheet (what the expert wrote around it). */
export function withoutTaskSheet(content: string): string {
  const lines = content.split("\n");
  const range = sheetRange(lines);
  if (!range) return content;
  return [...lines.slice(0, range[0]), ...lines.slice(range[1])].join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

// The turn Hermes's dispatcher opens on the worker's side to run a task (« work kanban task t_f98bdda9 »): stored as
// the member's message, it showed as a technical bubble at the top of the task's conversation (Leslie, 23/11).
const WORK_RE = /^\s*work kanban task (t_[0-9a-z]+)\b/i;

/** The task id of the dispatcher's opening turn, or null. */
export function kanbanWork(content: string): string | null {
  return WORK_RE.exec(content)?.[1] ?? null;
}
