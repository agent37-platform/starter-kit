"use client";

import { renamed } from "@/lib/expert-renames";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type SyntheticEvent } from "react";
import { closestCenter, DndContext, KeyboardSensor, MouseSensor, pointerWithin, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type CollisionDetection, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useConversationStatus } from "@/components/activity/hooks";
import { Archive, Check, ChevronRight, ClipboardCheck, CornerDownRight, Folder, FolderMinus, FolderPlus, Layers, Link2, Loader2, MoreHorizontal, Palette, Pencil, Pin, PinOff, Plus, RotateCw, Search, Sparkles, Trash2, X } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useActivityState, useNotifications, usePendingApprovals } from "@/components/activity/ActivityProvider";
import { conversationStatus, convKey, expertKey } from "@/lib/activity";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useChatMarks } from "@/components/conversations/useChatMarks";
import { PROJECT_COLORS, PROJECT_NAME_MAX, addProject, arrangeWithProjects, editProject, movePinned, placeIn, projectsOf, removeProject, type ChatProject } from "@/lib/chat-marks";
import { newInProject } from "@/lib/new-in-project";
import { startsDrag } from "@/lib/row-drag";
import { cn } from "@/lib/utils";
import { latestRunPerRoutine } from "@/lib/routines";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { agentTabPath } from "@/lib/expert-tabs";
import { copyLater } from "@/lib/clipboard";
import { profileQuery } from "@/lib/profile-id";
import { useChatContext } from "./ChatProvider";
import { prefetchThread } from "./useChat";
import { sessionPath } from "@/lib/api-paths";
import { intentOf, whenIdle } from "@/components/usePrefetch";
import type { ChatSession } from "./types";
import { toMs } from "@/lib/activity";
import { isProposal, proposalLabel } from "@/lib/proposals";
import { UPDATES_SESSION, inUpdates, isUpdates } from "@/lib/updates";
import { teamProposals, unreadUpdates } from "@/lib/team-updates";
import { useTeamUpdates } from "./useTeamUpdates";

// A proposal (a routine run that delivered) by its subject, a background task by its routine, else its title.
const labelOf = (s: ChatSession) => renamed(s.background ? s.routine ?? "" : isProposal(s) ? proposalLabel(s) : s.title || "Nouvelle conversation");

// Hermes reports seconds or milliseconds depending on the build.
const activeAt = (s: ChatSession) => toMs(s.last_active);

// The short date at the end of a row: the hour today and yesterday, the weekday this week, the day and
// month before.
function shortWhen(at: number): string {
  const d = new Date(at);
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  if (at >= startOfToday.getTime() - 24 * 60 * 60 * 1000) return d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  if (at >= startOfToday.getTime() - 6 * 24 * 60 * 60 * 1000) return d.toLocaleDateString("fr-FR", { weekday: "short" });
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}

// Search ignores case and accents (« reference » finds « Référencement »).
const fold = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

const FOLDED_KEY = "yelema:rail-folded";
function readFolded(): Record<string, boolean> {
  try {
    const v = JSON.parse(localStorage.getItem(FOLDED_KEY) ?? "{}") as unknown;
    return v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter(([, b]) => typeof b === "boolean")) : {};
  } catch {
    return {};
  }
}

// Conversations grouped Aujourd'hui / Hier / Cette semaine / Plus ancien by last activity.
function groupSessions(sessions: ChatSession[]): { label: string; items: ChatSession[] }[] {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const today = startOfToday.getTime();
  const day = 24 * 60 * 60 * 1000;
  const groups = [
    { label: "Aujourd’hui", min: today, items: [] as ChatSession[] },
    { label: "Hier", min: today - day, items: [] as ChatSession[] },
    { label: "Cette semaine", min: today - 6 * day, items: [] as ChatSession[] },
    { label: "Plus ancien", min: -Infinity, items: [] as ChatSession[] },
  ];
  for (const s of [...sessions].sort((a, b) => activeAt(b) - activeAt(a))) {
    const at = activeAt(s);
    groups.find((g) => at >= g.min)!.items.push(s);
  }
  return groups.filter((g) => g.items.length > 0);
}

// No « Archivées » here (Leslie, 25/10): archived conversations are found under Toutes les conversations.
type Filter = "all" | "unread" | "routines";
const PINNED = "Épinglées";

// A pinned conversation moves by dragging it: with the mouse after a few pixels, so a click still
// opens it; on a touch screen after a long press, so the list still scrolls; with the keyboard by Space then the arrows.
function SortableRow({ id, disabled, children }: { id: string; disabled: boolean; children: ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id, disabled });
  const fromRow = Object.fromEntries(
    Object.entries(listeners ?? {}).map(([name, on]) => [name, (e: SyntheticEvent) => startsDrag(e.currentTarget, e.target as Element, name === "onKeyDown") && on(e)])
  );
  return (
    <div
      ref={(el) => {
        setNodeRef(el);
        setActivatorNodeRef(el);
      }}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      {...attributes}
      {...fromRow}
      aria-roledescription="conversation déplaçable"
      className={cn("rounded-[10px] outline-none focus-visible:ring-2 focus-visible:ring-brand/40", isDragging && "relative z-10 cursor-grabbing bg-surface shadow-lg")}
    >
      {children}
    </div>
  );
}
// Any conversation, pinned or not, is dragged onto a project to file it there. Same gestures as above.
function DraggableRow({ id, disabled, children }: { id: string; disabled: boolean; children: ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, isDragging } = useDraggable({ id, disabled });
  const fromRow = Object.fromEntries(
    Object.entries(listeners ?? {}).map(([name, on]) => [name, (e: SyntheticEvent) => startsDrag(e.currentTarget, e.target as Element, name === "onKeyDown") && on(e)])
  );
  return (
    <div
      ref={(el) => {
        setNodeRef(el);
        setActivatorNodeRef(el);
      }}
      style={{ transform: CSS.Translate.toString(transform) }}
      {...attributes}
      {...fromRow}
      aria-roledescription="conversation déplaçable"
      className={cn("rounded-[10px] outline-none focus-visible:ring-2 focus-visible:ring-brand/40", isDragging && "relative z-20 cursor-grabbing bg-surface shadow-lg")}
    >
      {children}
    </div>
  );
}

const PROJECT_DROP = "projet:";

/** A project's row is where a dragged conversation lands: outlined while one hovers over it. */
function ProjectDrop({ id, children }: { id: string; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: `${PROJECT_DROP}${id}` });
  return (
    <div ref={setNodeRef} className={cn("rounded-[10px] transition-colors", isOver && "bg-tint ring-2 ring-brand/50")}>
      {children}
    </div>
  );
}

// A project under the pointer wins; otherwise the nearest pinned row (to reorder the pinned ones).
// A project takes a row only when the pointer is on it; otherwise the closest pinned row, never a project
// (a click that moves a few pixels or an abandoned drag would file the conversation).
const railCollision: CollisionDetection = (args) => {
  const onProject = pointerWithin(args).filter((c) => String(c.id).startsWith(PROJECT_DROP));
  if (onProject.length) return onProject;
  return closestCenter({ ...args, droppableContainers: args.droppableContainers.filter((c) => !String(c.id).startsWith(PROJECT_DROP)) });
};

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "Tout" },
  { id: "unread", label: "Non lues" },
  { id: "routines", label: "Routines" },
];

const BADGES = {
  running: { text: "En cours…", className: "text-ink-3" },
  unread: { text: "Nouvelle réponse", className: "text-brand-ink" },
  failed: { text: "La réponse a échoué", className: "text-ko" },
  waiting: { text: "Accord attendu", className: "text-orange-700 dark:text-orange-300" },
} as const;

function ConversationBadge({ status, proposal = false }: { status: keyof typeof BADGES; proposal?: boolean }) {
  const { className } = BADGES[status];
  // An unread proposal is a new one, not an answer.
  const text = proposal && status === "unread" ? "Nouvelle routine" : BADGES[status].text;
  return (
    <span className={cn("flex items-center gap-1 text-[11.5px] font-semibold", className)}>
      {status === "running" ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> : <span className="size-1.5 rounded-full bg-current" aria-hidden />}
      {text}
    </span>
  );
}

// The conversation rail of one expert: in the expert's left column on a computer, in a side panel on
// phones and tablets (`onNavigate` closes it). Selecting or starting a thread updates the chat URL
// (?session=) so refresh/Back/share reopen it. Routine runs repeat the same title every day, so they
// show their repeat icon and have their own filter, and « Plus ancien » starts folded, so they never drown
// the conversations people started.
const TOP_AHEAD = 1;

export function ChatSidebar({ onNavigate }: { onNavigate?: () => void } = {}) {
  const { agentId, profile, sessions, activeSessionId, onChatTab, loadingSessions, reloadSessions, refreshingSessions, sessionsError, selectSession, startNewChat, deleteSession, renameSession } =
    useChatContext();
  const statusOf = useConversationStatus(agentId, profile);
  const { items: asked } = usePendingApprovals();
  const waitingIds = useMemo(() => new Set(asked.filter((p) => p.agentId === agentId && p.profile === profile && p.sessionId).map((p) => p.sessionId)), [asked, agentId, profile]);
  // The open thread stays "active" even when you're on another tab (so its stream isn't cancelled),
  // but it should only look selected in the rail while the Chat tab is actually showing.
  const highlightedSessionId = onChatTab ? activeSessionId : null;
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const pendingDelete = sessions.find((s) => s.session_id === pendingDeleteId) ?? null;
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  // A group the person folded stays folded (kept in this browser); « Plus ancien » starts folded.
  const [folded, setFolded] = useState<Record<string, boolean>>({});
  useEffect(() => setFolded(readFolded()), []);
  const setFold = (label: string, shut: boolean) =>
    setFolded((prev) => {
      const next = { ...prev, [label]: shut };
      try {
        localStorage.setItem(FOLDED_KEY, JSON.stringify(next));
      } catch {
        /* storage off: the choice lasts for this visit */
      }
      return next;
    });
  // A row hovered, touched or focused is read ahead; the newest thread is read once the rail shows (not on a touch screen).
  const rowTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const top = sessions.filter((s) => s.session_id !== activeSessionId).slice(0, TOP_AHEAD).map((s) => s.session_id).join(",");
  useEffect(() => {
    if (!top || window.matchMedia("(pointer: coarse)").matches) return;
    const t = setTimeout(() => whenIdle(() => top.split(",").forEach((sid) => prefetchThread(agentId, profile, sid))), 1_500);
    return () => clearTimeout(t);
  }, [agentId, profile, top]);
  const unreadIds = sessions.filter((s) => statusOf(s.session_id) === "unread").map((s) => s.session_id);
  const unreadCount = unreadIds.length;
  const { markRead } = useNotifications();
  const { marks, mark, update } = useChatMarks();
  const space = expertKey(agentId, profile);
  const keyOf = (s: ChatSession) => convKey(agentId, profile, s.session_id);
  const pinnedIds = new Set(marks.pinned);
  // Archived conversations leave the rail (Toutes les conversations keeps them under « Archivées »); pinned
  // ones head it, above the dates.
  const archivedIds = new Set(marks.archived);
  const rail = useMemo(() => {
    const q = fold(query.trim());
    let found = q ? sessions.filter((s) => fold(labelOf(s)).includes(q)) : sessions;
    if (filter === "unread") found = found.filter((s) => statusOf(s.session_id) === "unread");
    // « Routines » shows each routine once, at its latest run; a search still finds every run.
    if (filter === "routines") found = q ? found.filter((s) => s.routine) : latestRunPerRoutine(found.filter((s) => s.routine));
    // « Tout » holds what the expert proposed on its own too; background tasks stay under « Routines » with the routines'
    // runs. An unread one still shows in « Non lues » and the bell. A search still finds them.
    if (filter === "all" && !q) found = found.filter((s) => !s.background);
    // What the expert proposes on its own waits in Updates (Djénéba's, for the whole team) until the member takes it up.
    // Without a profile, or for an Expert other than Djénéba, there is
    // no Updates row: its routine runs stay under « Routines » and « Non lues », never in « Tout » (Leslie, 10/12 :
    // « les crons, routines ne doivent pas être dans tout, ça pollue »).
    if (filter === "all" && !q) found = found.filter((s) => !inUpdates(s, convKey(agentId, profile, s.session_id), marks));
    const arranged = arrangeWithProjects(found, (s) => convKey(agentId, profile, s.session_id), marks, space);
    // Projects head « Tout »; a search or a filter lists what it finds by date.
    const inProjects = filter === "all" && !q;
    const { pinned, rest } = inProjects ? arranged : { pinned: [...arranged.pinned, ...arranged.projects.flatMap((p) => p.items)], rest: arranged.rest };
    return { projects: inProjects ? arranged.projects : [], dated: [...(pinned.length ? [{ label: PINNED, items: pinned }] : []), ...groupSessions(rest)] };
  }, [sessions, query, filter, statusOf, marks, agentId, profile, space]);
  const groups = rail.dated;
  // Pinned rows are put in order by dragging, in « Tout » without a search (a filter shows a part of them).
  const canSort = filter === "all" && !query.trim();
  const dndId = useId();
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 350, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  const onRailDrop = (shown: string[]) => ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const target = String(over.id);
    if (target.startsWith(PROJECT_DROP)) {
      const id = target.slice(PROJECT_DROP.length);
      if (marks.inProject?.[String(active.id)] === id) return;
      update((m) => placeIn(m, String(active.id), id));
      const name = projects.find((p) => p.id === id)?.name;
      if (name) toast.success(`Rangée dans ${name}`);
      return;
    }
    update((m) => movePinned(m, shown, String(active.id), target));
  };
  const projects = projectsOf(marks, space);
  const projectOf = (s: ChatSession) => marks.inProject?.[keyOf(s)] ?? null;
  // Updates, at the head of Djénéba's rail only: every Expert's proposals not taken up yet, the unread ones counted
  // (Leslie, 14/12). Without Djénéba installed, each Expert keeps its own.
  const team = useTeamUpdates(agentId, profile, sessions);
  const activity = useActivityState();
  const updates = useMemo(() => {
    const fresh = teamProposals(team.spaces, marks, { fresh: true });
    const unread = unreadUpdates(team.spaces, marks, (k) => conversationStatus(activity, k) === "unread");
    return { unread, latest: fresh[0]?.session ?? null };
  }, [team.spaces, marks, activity]);

  function archive(s: ChatSession) {
    const key = keyOf(s);
    mark(key, "archived", true);
    toast("Conversation archivée", {
      description: "Elle reste dans Toutes les conversations, sous Archivées.",
      action: { label: "Annuler", onClick: () => mark(key, "archived", false) },
    });
  }
  // A search or a filter shows everything it finds, and the open thread is never hidden in a folded group.
  // Only the default fold of « Plus ancien » gives way to the open thread; a fold the person chose holds.
  const isFolded = (g: { label: string; items: ChatSession[] }) =>
    !query.trim() && filter === "all" && (folded[g.label] ?? g.label === "Plus ancien") && (g.label in folded || !g.items.some((s) => s.session_id === highlightedSessionId));
  const pick = (sessionId: string) => {
    selectSession(sessionId);
    onNavigate?.();
  };

  // Inline rename: the row's label swaps to a text input. Enter (or blur) commits; Escape cancels
  // without committing — `skipBlur` suppresses the commit the resulting blur would otherwise fire.
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const skipBlur = useRef(false);

  // « Copier le lien »: the conversation's own address (?session=), so its owner reopens it later and
  // keeps writing. With sharing on, the link also carries a sealed token (c=, 30 days, see
  // conversation-token.ts): a signed-in colleague of the same company who opens it is sent to the
  // read-only view instead of a 404. Without it, the link still works for the owner.
  async function copyLink(s: ChatSession) {
    const link = new URL(`${agentTabPath(agentId, "chat", profile)}?session=${encodeURIComponent(s.session_id)}`, window.location.origin);
    const mint = apiFetch<{ path: string; days: number }>(
      sessionPath(agentId, s.session_id, profileQuery(profile), "share"),
      { method: "POST", body: JSON.stringify({ title: labelOf(s) }) }
    ).then(
      (res) => ({ token: new URL(res.path, window.location.origin).searchParams.get("c"), days: res.days }),
      () => ({ token: null, days: 0 })
    );
    // Started during the click: see copyLater.
    const url = mint.then(({ token }) => {
      if (token) link.searchParams.set("c", token);
      return link.toString();
    });
    try {
      await copyLater(url);
      const { token, days } = await mint;
      toast.success(token ? `Lien copié. Il rouvre cette conversation, et vos collègues la lisent pendant ${days} jours.` : "Lien copié. Il rouvre cette conversation.");
    } catch {
      toast.error("Le lien n’a pas pu être copié. Réessayez.");
    }
  }

  function startRename(sessionId: string, current: string | null) {
    setEditingId(sessionId);
    setDraft(current ?? "");
  }

  function commitRename(sessionId: string, current: string | null) {
    setEditingId(null);
    const next = draft.trim();
    if (next && next !== (current ?? "")) renameSession(sessionId, next);
  }

  function onRenameKeyDown(e: KeyboardEvent<HTMLInputElement>, sessionId: string, current: string | null) {
    if (e.key === "Enter") {
      e.preventDefault();
      commitRename(sessionId, current);
    } else if (e.key === "Escape") {
      e.preventDefault();
      skipBlur.current = true;
      setEditingId(null);
    }
  }

  // Projects: a name typed in the rail (« + », or « Nouveau projet » from a conversation's menu, which then
  // goes in it), renamed in place, recoloured, removed (its conversations go back to the list).
  const [naming, setNaming] = useState<{ kind: "new"; forKey: string | null } | { kind: "rename"; id: string } | null>(null);
  const [projectDraft, setProjectDraft] = useState("");
  const [pendingProject, setPendingProject] = useState<ChatProject | null>(null);
  // A menu gives the focus back to its « … » as it closes: the name field opened from it keeps it instead.
  const keepFocus = useRef(false);
  const startNaming = (n: NonNullable<typeof naming>, current = "") => {
    keepFocus.current = true;
    setProjectDraft(current);
    setNaming(n);
  };
  // Focused once the menu is gone (a phone's panel keeps its focus while the menu closes).
  const nameInput = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (!naming) return;
    const t = setTimeout(() => nameInput.current?.focus(), 50);
    return () => clearTimeout(t);
  }, [naming]);
  const onMenuClosed = (e: Event) => {
    if (!keepFocus.current) return;
    keepFocus.current = false;
    e.preventDefault();
  };
  // A conversation started from a project goes in it as soon as it has its id:
  // the chat places it (src/lib/new-in-project.ts).
  const startIn = (project: ChatProject) => {
    setFold(`projet:${project.id}`, false);
    startNewChat();
    newInProject(space, project.id);
    onNavigate?.();
  };

  function commitNaming() {
    const n = naming;
    setNaming(null);
    if (!n) return;
    if (n.kind === "rename") return update((m) => editProject(m, n.id, { name: projectDraft }));
    // The id is drawn once: the change is made again on the account's copy and must give the same project.
    const id = crypto.randomUUID();
    update((m) => {
      const made = addProject(m, space, projectDraft, id);
      if (!made) return m;
      setFold(`projet:${made.project.id}`, false);
      return n.forKey ? placeIn(made.marks, n.forKey, made.project.id) : made.marks;
    });
  }
  const projectInput = (label: string) => (
    <input
      ref={nameInput}
      autoFocus
      value={projectDraft}
      maxLength={PROJECT_NAME_MAX}
      placeholder="Nom du projet"
      aria-label={label}
      onChange={(e) => setProjectDraft(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          commitNaming();
        } else if (e.key === "Escape") {
          e.preventDefault();
          setNaming(null);
        }
      }}
      onBlur={commitNaming}
      className="mb-1 w-full rounded-[10px] bg-soft px-2.5 py-2 text-sm text-ink outline-none ring-1 ring-brand/30"
    />
  );

  function renderProject({ project, items }: { project: ChatProject; items: ChatSession[] }) {
    const key = `projet:${project.id}`;
    // A project starts folded, but never hides the open thread unless the person folded it.
    const shut = (folded[key] ?? true) && (key in folded || !items.some((s) => s.session_id === highlightedSessionId));
    if (naming?.kind === "rename" && naming.id === project.id) return <div key={project.id}>{projectInput("Nom du projet")}</div>;
    return (
      <div key={project.id} className="mb-0.5">
        <ProjectDrop id={project.id}>
        <div className="group relative">
          <button
            type="button"
            onClick={() => setFold(key, !shut)}
            aria-expanded={!shut}
            className="flex min-h-10 w-full items-center gap-2 rounded-[10px] px-2.5 py-2 text-left text-[13.5px] font-semibold text-ink hover:bg-soft"
          >
            <span className="grid size-[22px] shrink-0 place-items-center rounded-[7px] text-white" style={{ background: project.color }} aria-hidden>
              <Folder className="size-3.5" />
            </span>
            <span className="min-w-0 flex-1 truncate">{project.name}</span>
            <span className="text-[11.5px] font-medium tabular-nums text-ink-3 group-hover:invisible group-has-[[data-state=open]]:invisible pointer-coarse:mr-7 pointer-coarse:group-hover:visible">{items.length}</span>
            <ChevronRight className={cn("h-3.5 w-3.5 shrink-0 text-ink-3 transition-transform group-hover:invisible group-has-[[data-state=open]]:invisible pointer-coarse:hidden", !shut && "rotate-90")} aria-hidden />
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label={`Actions pour le projet ${project.name}`}
              title="Renommer, changer la couleur ou supprimer"
              className="absolute right-1 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-ink-3 opacity-0 transition-opacity hover:bg-soft-2 hover:text-ink focus-visible:opacity-100 group-hover:opacity-100 data-[state=open]:opacity-100 pointer-coarse:opacity-100"
            >
              <MoreHorizontal className="h-4 w-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60 p-1.5" onCloseAutoFocus={onMenuClosed}>
              {profile && (
                <DropdownMenuItem onSelect={() => startIn(project)} className="gap-2.5 rounded-[10px] px-2.5 py-2 text-sm">
                  <Plus className="size-4" /> Nouvelle conversation
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onSelect={() => startNaming({ kind: "rename", id: project.id }, project.name)} className="gap-2.5 rounded-[10px] px-2.5 py-2 text-sm">
                <Pencil className="size-4" /> Renommer
              </DropdownMenuItem>
              <DropdownMenuSub>
                <DropdownMenuSubTrigger className="gap-2.5 rounded-[10px] px-2.5 py-2 text-sm">
                  <Palette className="size-4" /> Couleur
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="flex gap-1.5 p-2">
                  {PROJECT_COLORS.map((c) => (
                    <DropdownMenuItem
                      key={c}
                      onSelect={() => update((m) => editProject(m, project.id, { color: c }))}
                      aria-label={c === project.color ? "Couleur actuelle" : "Choisir cette couleur"}
                      className="grid size-8 place-items-center rounded-lg p-0 text-white"
                      style={{ background: c }}
                    >
                      {c === project.color && <Check className="size-4" />}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
              <DropdownMenuItem onSelect={() => setPendingProject(project)} className="gap-2.5 rounded-[10px] px-2.5 py-2 text-sm text-ko">
                <Trash2 className="size-4" /> Supprimer le projet
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        </ProjectDrop>
        {!shut && (
          <nav className="relative ml-[21px] flex flex-col gap-0.5 border-l-[1.5px] border-line pl-1.5">
            {items.map(draggableRow)}
            {profile && (
              <button
                type="button"
                onClick={() => startIn(project)}
                className="flex min-h-9 items-center gap-2 rounded-[10px] px-2.5 py-1.5 text-left text-[13px] font-medium text-ink-3 hover:bg-soft hover:text-ink"
              >
                <Plus className="size-3.5 shrink-0" aria-hidden /> Nouvelle conversation
              </button>
            )}
          </nav>
        )}
      </div>
    );
  }

  const projectChoices = (s: ChatSession) => (
    <>
      {projects.map((p) => (
        <DropdownMenuItem key={p.id} onSelect={() => update((m) => placeIn(m, keyOf(s), p.id))} className="gap-2.5 rounded-[10px] px-2.5 py-2 text-sm">
          <span className="grid size-[18px] shrink-0 place-items-center rounded-md text-white" style={{ background: p.color }} aria-hidden>
            <Folder className="!size-3" />
          </span>
          <span className="min-w-0 flex-1 truncate">{p.name}</span>
          {projectOf(s) === p.id && <Check className="size-4 text-brand-ink" aria-label="Déjà dans ce projet" />}
        </DropdownMenuItem>
      ))}
      {projects.length > 0 && <DropdownMenuSeparator />}
      <DropdownMenuItem onSelect={() => startNaming({ kind: "new", forKey: keyOf(s) })} className="gap-2.5 rounded-[10px] px-2.5 py-2 text-sm">
        <FolderPlus className="size-4" /> Nouveau projet
      </DropdownMenuItem>
    </>
  );

  // In « Tout » without a search every row can be dragged onto a project.
  const draggableRow = (s: ChatSession) =>
    canSort && projects.length ? (
      <DraggableRow key={s.session_id} id={keyOf(s)} disabled={editingId === s.session_id}>
        {renderRow(s)}
      </DraggableRow>
    ) : (
      renderRow(s)
    );

  function renderRow(s: ChatSession) {
    // A proposal is named after its subject (else its routine) and carries the sparkle and « Proposition ».
    const label = labelOf(s);
    const proposal = isProposal(s);
    // A proposal taken up from Updates reads as the conversation it became, with the arrow it came by.
    const taken = proposal && (marks.dug ?? []).includes(keyOf(s));
    // An agreement waits in this conversation: said unless a turn runs there.
    const read = statusOf(s.session_id);
    const status = read !== "running" && waitingIds.has(s.session_id) ? "waiting" : read;
    const pinned = pinnedIds.has(keyOf(s));
    if (editingId === s.session_id)
      return (
        <input
          key={s.session_id}
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onFocus={(e) => e.currentTarget.select()}
          onKeyDown={(e) => onRenameKeyDown(e, s.session_id, s.title)}
          onBlur={() => {
            if (skipBlur.current) {
              skipBlur.current = false;
              return;
            }
            commitRename(s.session_id, s.title);
          }}
          aria-label="Nom de la conversation"
          className="w-full rounded-[10px] bg-soft px-2.5 py-2 text-sm text-ink outline-none ring-1 ring-brand/30"
        />
      );
    return (
      <div key={s.session_id} className="group relative">
        <button
          type="button"
          {...intentOf(rowTimer, () => prefetchThread(agentId, profile, s.session_id))}
          onClick={() => pick(s.session_id)}
          onDoubleClick={() => startRename(s.session_id, s.title)}
          className={cn(
            "flex min-h-10 w-full select-none items-center gap-2 rounded-[10px] px-2.5 py-2 text-left text-[13.5px] transition-colors",
            highlightedSessionId === s.session_id ? "bg-soft-2 font-semibold text-ink" : pinned ? "bg-tint text-ink hover:bg-soft" : "text-ink-2 hover:bg-soft"
          )}
        >
          {/* A pinned thread carries its pin and a light tint (Leslie, 31/10): it stands out from the dates. */}
          {pinned && <Pin className="h-3.5 w-3.5 shrink-0 text-brand-ink" aria-label="Épinglée" />}
          {s.background ? <Layers className="h-3.5 w-3.5 shrink-0 text-ink-3" aria-label="Tâche de fond" /> : s.handed ? <ClipboardCheck className="h-3.5 w-3.5 shrink-0 text-brand-ink" aria-label="Tâche confiée" /> : taken ? <CornerDownRight className="h-3.5 w-3.5 shrink-0 text-brand-ink" aria-label="Venue d’Updates" /> : proposal && <Sparkles className="h-3.5 w-3.5 shrink-0 text-brand-ink" aria-hidden />}
          <span className="min-w-0 flex-1">
            <span className={cn("block truncate", status === "unread" && "font-semibold text-ink")}>{label}</span>
            {proposal && !taken && !status && <span className="block text-[11.5px] font-semibold text-brand-ink">Routine</span>}
            {status && <ConversationBadge status={status} proposal={proposal} />}
          </span>
          {/* The date gives way to the row's actions on hover, and while « … » holds the focus (back from its menu). */}
          <span className="shrink-0 text-[11.5px] font-normal tabular-nums text-ink-3 group-hover:invisible group-has-[[data-state=open]]:invisible group-has-[:focus-visible]:invisible pointer-coarse:mr-7 pointer-coarse:group-hover:visible pointer-coarse:group-has-[[data-state=open]]:visible">{shortWhen(activeAt(s))}</span>
        </button>
        {/* Renommer, Épingler, Copier, Archiver and Supprimer behind « … »: on hover with a mouse, always shown on a touch screen. */}
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={`Actions pour ${label}`}
            title="Renommer, épingler, ranger, copier, archiver ou supprimer"
            className="absolute right-1 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-ink-3 opacity-0 transition-opacity hover:bg-soft-2 hover:text-ink focus-visible:opacity-100 group-hover:opacity-100 data-[state=open]:opacity-100 pointer-coarse:opacity-100"
          >
            <MoreHorizontal className="h-4 w-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60 p-1.5" onCloseAutoFocus={onMenuClosed}>
            <DropdownMenuItem onSelect={() => startRename(s.session_id, s.title)} className="gap-2.5 rounded-[10px] px-2.5 py-2 text-sm">
              <Pencil className="size-4" /> Renommer
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => mark(keyOf(s), "pinned", !pinnedIds.has(keyOf(s)))} className="gap-2.5 rounded-[10px] px-2.5 py-2 text-sm">
              {pinnedIds.has(keyOf(s)) ? (
                <>
                  <PinOff className="size-4" /> Désépingler
                </>
              ) : (
                <>
                  <Pin className="size-4" /> Épingler
                </>
              )}
            </DropdownMenuItem>
            {/* A computer opens the projects beside the menu; a phone, where a side menu leaves the screen, lists them in it. */}
            <DropdownMenuSub>
              <DropdownMenuSubTrigger className="gap-2.5 rounded-[10px] px-2.5 py-2 text-sm max-sm:hidden">
                <Folder className="size-4" /> Ranger dans un projet
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="w-56 p-1.5">{projectChoices(s)}</DropdownMenuSubContent>
            </DropdownMenuSub>
            <div className="sm:hidden">
              <DropdownMenuSeparator />
              <p className="px-2.5 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-3">Ranger dans un projet</p>
              {projectChoices(s)}
              <DropdownMenuSeparator />
            </div>
            {projectOf(s) && (
              <DropdownMenuItem onSelect={() => update((m) => placeIn(m, keyOf(s), null))} className="gap-2.5 rounded-[10px] px-2.5 py-2 text-sm">
                <FolderMinus className="size-4" /> Sortir du projet
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onSelect={() => void copyLink(s)} className="gap-2.5 rounded-[10px] px-2.5 py-2 text-sm">
              <Link2 className="size-4" /> Copier le lien
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => (archivedIds.has(keyOf(s)) ? mark(keyOf(s), "archived", false) : archive(s))} className="gap-2.5 rounded-[10px] px-2.5 py-2 text-sm">
              <Archive className="size-4" /> {archivedIds.has(keyOf(s)) ? "Désarchiver" : "Archiver"}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setPendingDeleteId(s.session_id)} className="gap-2.5 rounded-[10px] px-2.5 py-2 text-sm text-ko">
              <Trash2 className="size-4" /> Supprimer
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    );
  }


  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex items-center justify-between px-2.5 pb-2 pt-1">
          <span className="text-[15px] font-bold text-ink">
            Conversations{sessions.length > 0 && <span className="ml-1 font-semibold tabular-nums text-ink-3">({sessions.length})</span>}
          </span>
          <span className="flex items-center gap-1">
          <button
            type="button"
            onClick={reloadSessions}
            disabled={refreshingSessions}
            aria-label="Actualiser"
            title="Actualiser"
            className="grid h-8 w-8 place-items-center rounded-lg text-ink-3 hover:bg-soft hover:text-ink disabled:opacity-60"
          >
            <RotateCw className={`h-4 w-4${refreshingSessions ? " animate-spin" : ""}`} />
          </button>
          </span>
        </div>
        {/* An expert's new conversation starts from its list of conversations (Leslie, 28/10). */}
        {profile && (
          <button
            type="button"
            onClick={() => {
              startNewChat();
              onNavigate?.();
            }}
            className="mx-1 mb-2.5 inline-flex h-10 items-center justify-center gap-1.5 rounded-[10px] border border-brand/60 bg-surface text-[13.5px] font-semibold text-brand-ink transition-colors hover:bg-tint"
          >
            <Plus className="h-4 w-4" />
            Nouvelle conversation
          </button>
        )}
        {sessionsError ? (
          <p className="px-2.5 pb-2 text-xs text-ink-3">
            Liste non mise à jour : l’instance ne répond pas.{" "}
            <button type="button" onClick={reloadSessions} className="underline">
              Réessayer
            </button>
          </p>
        ) : null}
        {sessions.length > 0 && (
          <label className="relative mx-1 mb-2 block">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-3" aria-hidden />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Chercher"
              aria-label="Rechercher une conversation"
              className="h-9 w-full rounded-[10px] border border-line bg-soft pl-8 pr-8 text-[13px] text-ink outline-none placeholder:text-ink-3 focus:border-brand/40 focus:bg-surface [&::-webkit-search-cancel-button]:hidden"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Effacer la recherche"
                className="absolute right-1 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-md text-ink-3 hover:text-ink"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </label>
        )}

        {sessions.length > 0 && (
          // One bar across the column, set on the search field (Leslie, 27/10, choice C): three equal places.
          // No « Tout marquer comme lu » here (Leslie, 31/10): it sits at the top of the « Non lues » list.
          <div role="group" aria-label="Filtrer les conversations" className="mx-1 mb-2.5 grid grid-cols-3 gap-0.5 rounded-xl bg-soft p-[3px]">
            {FILTERS.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                onClick={() => setFilter(id)}
                aria-pressed={filter === id}
                className={cn(
                  "inline-flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-[9px] px-2 text-[12.5px] font-semibold transition-colors",
                  filter === id ? "bg-surface text-brand-ink shadow-[0_1px_3px_rgba(20,10,60,0.12)]" : "text-ink-2 hover:text-ink"
                )}
              >
                {label}
                {/* A dot, not a number (Leslie, 28/10, A): the count is on the bell. After the word, on its
                    line (Leslie, 31/10), never in the tab's corner. */}
                {id === "unread" && unreadCount > 0 && <span className="size-1.5 shrink-0 rounded-full bg-brand" aria-label={`${unreadCount} non lues`} />}
              </button>
            ))}
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto">
          {filter === "unread" && unreadCount > 0 && (
            <button
              type="button"
              onClick={() => markRead(unreadIds.map((id) => convKey(agentId, profile, id)))}
              className="mb-1 ml-auto flex min-h-9 items-center rounded-[10px] px-2.5 text-[12.5px] font-semibold text-brand-ink hover:bg-soft"
            >
              Tout marquer comme lu
            </button>
          )}
          {loadingSessions ? (
            <div className="flex items-center gap-2 px-2.5 py-2 text-xs text-ink-3">
              <Loader2 className="h-3 w-3 animate-spin" /> Chargement…
            </div>
          ) : sessions.length === 0 ? (
            <p className="px-2.5 py-2 text-[13px] text-ink-3">Aucune conversation pour l’instant.</p>
          ) : (
            <>
            {team.show && filter === "all" && !query.trim() && (
              <button
                type="button"
                data-updates
                onClick={() => pick(UPDATES_SESSION)}
                className={cn(
                  "mb-1.5 flex min-h-12 w-full items-center gap-2.5 rounded-[12px] px-2.5 py-2 text-left transition-colors",
                  isUpdates(highlightedSessionId) ? "bg-soft-2" : updates.unread ? "bg-tint hover:bg-brand/15" : "hover:bg-soft"
                )}
              >
                <span className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-brand text-on-brand" aria-hidden>
                  <Sparkles className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13.5px] font-bold text-ink">Updates</span>
                  <span className="block truncate text-[12px] text-ink-3">
                    {updates.unread > 1 ? `${updates.unread} nouvelles routines` : updates.latest ? proposalLabel(updates.latest) : "Rien de nouveau"}
                  </span>
                </span>
                {updates.unread > 0 && (
                  <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-brand px-1.5 text-[11px] font-bold tabular-nums text-on-brand" aria-label={`${updates.unread} non lues`}>
                    {updates.unread}
                  </span>
                )}
              </button>
            )}
            <DndContext id={dndId} sensors={sensors} collisionDetection={railCollision} onDragEnd={onRailDrop(rail.dated.find((g) => g.label === PINNED)?.items.map(keyOf) ?? [])}>
            {(rail.projects.length > 0 || naming?.kind === "new") && (
              <div className="mb-1.5">
                <div className="flex min-h-9 items-center px-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-3">
                  Projets
                  <button
                    type="button"
                    onClick={() => startNaming({ kind: "new", forKey: null })}
                    aria-label="Nouveau projet"
                    title="Nouveau projet"
                    className="ml-auto grid size-7 place-items-center rounded-md text-ink-3 hover:bg-soft hover:text-ink"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
                {naming?.kind === "new" && projectInput("Nom du nouveau projet")}
                {rail.projects.map(renderProject)}
              </div>
            )}
            {groups.map((g) => {
              const shut = isFolded(g);
              return (
                <div key={g.label} className="mb-1.5">
                  <button
                    type="button"
                    onClick={() => setFold(g.label, !shut)}
                    aria-expanded={!shut}
                    className="flex min-h-9 w-full items-center gap-1.5 rounded-[10px] px-2 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-3 hover:bg-soft"
                  >
                    <ChevronRight className={cn("h-3.5 w-3.5 transition-transform", !shut && "rotate-90")} aria-hidden />
                    {g.label === PINNED && <Pin className="h-3.5 w-3.5 text-brand-ink" aria-hidden />}
                    {g.label}
                    <span className="ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-soft px-1.5 text-[11px] tabular-nums tracking-normal">{g.items.length}</span>
                  </button>
                  {!shut && g.label === PINNED && canSort && g.items.length > 1 ? (
                      <SortableContext items={g.items.map(keyOf)} strategy={verticalListSortingStrategy}>
                        <nav className="flex flex-col gap-0.5">
                          {g.items.map((s) => (
                            <SortableRow key={s.session_id} id={keyOf(s)} disabled={editingId === s.session_id}>
                              {renderRow(s)}
                            </SortableRow>
                          ))}
                        </nav>
                      </SortableContext>
                  ) : (
                    !shut && <nav className="flex flex-col gap-0.5">{g.items.map(draggableRow)}</nav>
                  )}
                </div>
              );
            })}
            </DndContext>
            </>
          )}
          {!loadingSessions && sessions.length > 0 && groups.length === 0 && rail.projects.length === 0 && (
            <p className="px-2.5 py-2 text-[13px] text-ink-3">
              {query.trim() ? "Aucune conversation ne correspond." : filter === "unread" ? "Tout est lu." : filter === "all" ? "Aucune conversation pour l’instant." : "Aucune routine pour l’instant."}
            </p>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={!!pendingProject}
        onOpenChange={(open) => {
          if (!open) setPendingProject(null);
        }}
        title="Supprimer le projet ?"
        description={`« ${pendingProject?.name ?? ""} » disparaît. Ses conversations reviennent dans la liste, aucune n’est supprimée.`}
        confirmText="Supprimer le projet"
        destructive
        onConfirm={async () => {
          if (pendingProject) update((m) => removeProject(m, pendingProject.id));
        }}
      />
      <ConfirmDialog
        open={!!pendingDeleteId}
        onOpenChange={(open) => {
          if (!open) setPendingDeleteId(null);
        }}
        title="Supprimer la conversation ?"
        description={`« ${pendingDelete?.title || "Nouvelle conversation"} » sera supprimée. Cette action est définitive.`}
        confirmText="Supprimer"
        destructive
        onConfirm={async () => {
          if (!pendingDeleteId) return;
          await deleteSession(pendingDeleteId);
        }}
      />
    </>
  );
}
