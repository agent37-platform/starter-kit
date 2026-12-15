// Pinned and archived conversations, by convKey (instance | profile | session). Pinned ones head the
// lists; archived ones leave them and are found again in « Toutes les conversations ». Projects group an
// expert's conversations at the top of its rail: a project belongs to one expert
// (`space`, the convKey prefix instance | profile) and a conversation sits in one project at most. Pure, so
// `node --test` runs it as is; the browser storage lives in components/conversations/useChatMarks.

export interface ChatProject {
  id: string;
  name: string;
  color: string;
  space: string;
}

export interface ChatMarks {
  pinned: string[];
  archived: string[];
  projects?: ChatProject[];
  /** convKey → project id. */
  inProject?: Record<string, string>;
  /** Proposals the member took up from Updates (Creuser, Oui): conversations of the list from then on. */
  dug?: string[];
  /** Proposals put aside in Updates (« Plus tard »). */
  later?: string[];
}

export const NO_MARKS: ChatMarks = { pinned: [], archived: [] };

/** The project colours, in the order a new project takes them. */
export const PROJECT_COLORS = ["#E4765A", "#8D68FA", "#2E4EC4", "#2F9E6E", "#D9A21B", "#C04B8A"] as const;
export const PROJECT_NAME_MAX = 60;

export function parseMarks(raw: string | null): ChatMarks {
  try {
    const v = JSON.parse(raw ?? "") as Partial<ChatMarks> & Record<string, unknown>;
    const list = (x: unknown) => (Array.isArray(x) ? x.filter((k): k is string => typeof k === "string") : []);
    const marks: ChatMarks = { pinned: list(v.pinned), archived: list(v.archived) };
    if (Array.isArray(v.projects)) {
      marks.projects = (v.projects as unknown[]).flatMap((p) => {
        const o = p as Partial<ChatProject> | null;
        if (!o || typeof o.id !== "string" || typeof o.name !== "string" || typeof o.space !== "string") return [];
        const name = o.name.trim().slice(0, PROJECT_NAME_MAX);
        if (!o.id || !name) return [];
        const color = (PROJECT_COLORS as readonly string[]).includes(o.color ?? "") ? o.color! : PROJECT_COLORS[0];
        return [{ id: o.id, name, color, space: o.space }];
      });
    }
    if (v.inProject && typeof v.inProject === "object") {
      const known = new Set((marks.projects ?? []).map((p) => p.id));
      marks.inProject = Object.fromEntries(Object.entries(v.inProject as Record<string, unknown>).filter((e): e is [string, string] => typeof e[1] === "string" && known.has(e[1])));
    }
    if (Array.isArray(v.dug)) marks.dug = list(v.dug);
    if (Array.isArray(v.later)) marks.later = list(v.later);
    return marks;
  } catch {
    return NO_MARKS;
  }
}

export function projectsOf(marks: ChatMarks, space: string): ChatProject[] {
  return (marks.projects ?? []).filter((p) => p.space === space);
}

/** A new project in an expert's rail: the next colour, a name cut to its bound. Empty names are refused (null). */
export function addProject(marks: ChatMarks, space: string, name: string, id: string): { marks: ChatMarks; project: ChatProject } | null {
  const clean = name.trim().slice(0, PROJECT_NAME_MAX);
  if (!clean) return null;
  // Made again on the account's copy: a project already there with this id is not added twice.
  const there = (marks.projects ?? []).find((p) => p.id === id);
  if (there) return { marks, project: there };
  const color = PROJECT_COLORS[projectsOf(marks, space).length % PROJECT_COLORS.length];
  const project = { id, name: clean, color, space };
  return { marks: { ...marks, projects: [...(marks.projects ?? []), project] }, project };
}

export function editProject(marks: ChatMarks, id: string, change: { name?: string; color?: string }): ChatMarks {
  return {
    ...marks,
    projects: (marks.projects ?? []).map((p) => {
      if (p.id !== id) return p;
      const name = change.name?.trim().slice(0, PROJECT_NAME_MAX);
      const color = change.color && (PROJECT_COLORS as readonly string[]).includes(change.color) ? change.color : p.color;
      return { ...p, name: name || p.name, color };
    }),
  };
}

/** Removing a project sends its conversations back to the list; none is deleted. */
export function removeProject(marks: ChatMarks, id: string): ChatMarks {
  return {
    ...marks,
    projects: (marks.projects ?? []).filter((p) => p.id !== id),
    inProject: Object.fromEntries(Object.entries(marks.inProject ?? {}).filter(([, pid]) => pid !== id)),
  };
}

/** Puts a conversation in a project, or takes it out (null). */
export function placeIn(marks: ChatMarks, key: string, projectId: string | null): ChatMarks {
  const inProject = { ...(marks.inProject ?? {}) };
  if (projectId && (marks.projects ?? []).some((p) => p.id === projectId)) inProject[key] = projectId;
  else delete inProject[key];
  return { ...marks, inProject };
}

/** A server copy that has never held projects keeps the browser's (an older back office drops the field). */
export function keepLocalProjects(server: ChatMarks, local: ChatMarks): ChatMarks {
  // A back office that does not keep them yet drops what it does not know: the browser's copy holds meanwhile.
  const kept = { ...server };
  if (server.dug === undefined && local.dug?.length) kept.dug = local.dug;
  if (server.later === undefined && local.later?.length) kept.later = local.later;
  if (server.projects !== undefined || !local.projects?.length) return kept;
  return { ...kept, projects: local.projects, inProject: local.inProject };
}

/** True when this browser holds a project or an Updates choice the account's copy lacks. */
export function onlyHereMarks(server: Partial<ChatMarks> | null | undefined, local: ChatMarks): boolean {
  const s = server ?? {};
  const lacks = (there: readonly string[] | undefined, here: readonly string[] | undefined) => (here ?? []).some((k) => !(there ?? []).includes(k));
  return lacks(s.projects?.map((p) => p.id), local.projects?.map((p) => p.id)) || lacks(s.dug, local.dug) || lacks(s.later, local.later);
}

const MAX_CHOICES = 500;

/** The account's copy with what only this browser holds added: its projects, their conversations, its Updates choices.
 * The account wins where both hold something (a conversation's project, a choice taken up). */
export function withHere(server: ChatMarks, local: ChatMarks): ChatMarks {
  const ids = new Set((server.projects ?? []).map((p) => p.id));
  const projects = [...(server.projects ?? []), ...(local.projects ?? []).filter((p) => !ids.has(p.id))];
  const known = new Set(projects.map((p) => p.id));
  const inProject = { ...Object.fromEntries(Object.entries(local.inProject ?? {}).filter(([, id]) => known.has(id))), ...server.inProject };
  const both = (a: string[] | undefined, b: string[] | undefined) => [...new Set([...(a ?? []), ...(b ?? [])])].slice(0, MAX_CHOICES);
  const dug = both(server.dug, local.dug);
  return { ...server, projects, inProject, dug, later: both(server.later, local.later).filter((k) => !dug.includes(k)) };
}

/** Pinning brings a conversation back from the archive; archiving unpins it. */
export function setMark(marks: ChatMarks, key: string, mark: "pinned" | "archived", on: boolean): ChatMarks {
  const other = mark === "pinned" ? "archived" : "pinned";
  const without = (l: string[]) => l.filter((k) => k !== key);
  return {
    ...marks,
    [mark]: on ? [key, ...without(marks[mark])] : without(marks[mark]),
    [other]: on ? without(marks[other]) : marks[other],
  } as ChatMarks;
}

/** Moves a pinned conversation among the ones a rail shows (Leslie, 10/12: « faire glisser »). `shown` is the
 * pinned keys in the order the rail shows them; only their slots in `pinned` change, so the pins of other
 * experts, and the ones a project or an archive hides, keep their place. */
export function movePinned(marks: ChatMarks, shown: readonly string[], from: string, to: string): ChatMarks {
  const a = shown.indexOf(from);
  const b = shown.indexOf(to);
  if (a < 0 || b < 0 || a === b) return marks;
  const order = [...shown];
  order.splice(b, 0, ...order.splice(a, 1));
  const slots = new Set(shown);
  let i = 0;
  return { ...marks, pinned: marks.pinned.map((k) => (slots.has(k) ? order[i++]! : k)) };
}

/** The rows that stay in a list (archived ones out), the pinned first in the order they were pinned. */
export function arrange<T>(rows: readonly T[], keyOf: (r: T) => string, marks: ChatMarks): { pinned: T[]; rest: T[] } {
  const archived = new Set(marks.archived);
  const kept = rows.filter((r) => !archived.has(keyOf(r)));
  const rank = new Map(marks.pinned.map((k, i) => [k, i]));
  const pinned = kept.filter((r) => rank.has(keyOf(r))).sort((a, b) => rank.get(keyOf(a))! - rank.get(keyOf(b))!);
  return { pinned, rest: kept.filter((r) => !rank.has(keyOf(r))) };
}

/** An expert's rail: its projects with their rows (open ones first in the project), then the pinned and the
 * rest, both without the rows a project holds. Archived rows stay out everywhere. */
export function arrangeWithProjects<T>(
  rows: readonly T[],
  keyOf: (r: T) => string,
  marks: ChatMarks,
  space: string
): { projects: { project: ChatProject; items: T[] }[]; pinned: T[]; rest: T[] } {
  const { pinned, rest } = arrange(rows, keyOf, marks);
  const where = marks.inProject ?? {};
  const projects = projectsOf(marks, space).map((project) => ({ project, items: [...pinned, ...rest].filter((r) => where[keyOf(r)] === project.id) }));
  const placed = (r: T) => projects.some((p) => p.project.id === where[keyOf(r)]);
  return { projects, pinned: pinned.filter((r) => !placed(r)), rest: rest.filter((r) => !placed(r)) };
}
