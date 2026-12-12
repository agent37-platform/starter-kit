import type { ChatSession } from "../components/chat/types.ts";
import type { RoutineSession } from "./activity.ts";
import { DEFAULT_PROFILE, isProfileId } from "./profile-id.ts";
import { kanbanTaskOpening, kanbanWork } from "./kanban-notice.ts";
import { isMemoryRun, routineOfSession, type RunOutcome } from "./routines.ts";
import { sessionTitle } from "./session-title.ts";
import { isEmptySession, isSystemSession } from "./system-sessions.ts";
import type { SessionSummary } from "./types.ts";
import { callStartOf, callTitle, isCallSession, isVoiceSession } from "./voice-sessions.ts";

// An instance's session listing turned into what the app shows: the rail of one space and its routine
// runs for the bell. Shared by the per-profile and the grouped reads. No `@/` imports: tested.

export const RUNS_PER_PROFILE = 20;
export type Outcomes = ReadonlyMap<string, RunOutcome>;

const activeAt = (s: SessionSummary) => s.last_active ?? s.started_at ?? 0;

export const BACKGROUND_LABEL = "Tâche de fond";
/** A task another Expert (Djénéba, most often) handed over: a conversation of its own (Leslie, 12/12). */
export const HANDED_LABEL = "Tâche confiée";

/** Whether a conversation is the one Hermes opens to run a background task (« work kanban task t_… », or one that
 * opens on the task's sheet « # Kanban task t_…: titre », Leslie 07/12 : « on comprend pas que c'est une tâche »). */
export function isBackgroundSession(s: Pick<SessionSummary, "preview" | "title">): boolean {
  return kanbanWork(s.preview ?? "") !== null || kanbanWork(s.title ?? "") !== null || kanbanTaskOpening(s.preview ?? "") !== null;
}

// Its name: the title Hermes gave it when it reads as words, else the task's own title from its sheet, else
// « Tâche de fond » (07/12 : « la convo n'a pas de nom »).
function backgroundName(s: SessionSummary): string {
  const t = (s.title ?? "").trim();
  if (t && kanbanWork(t) === null && kanbanTaskOpening(t) === null) return `${BACKGROUND_LABEL} : ${t}`;
  const sheet = kanbanTaskOpening(s.preview ?? "")?.title;
  return sheet ? `${BACKGROUND_LABEL} : ${sheet}` : BACKGROUND_LABEL;
}

const taskOf = (s: SessionSummary) => kanbanWork(s.preview ?? "") ?? kanbanWork(s.title ?? "") ?? kanbanTaskOpening(s.preview ?? "")?.taskId ?? null;

/** The rail: a routine run is a conversation only once it is known to have delivered. A task handed over by another
 * Expert is a conversation of its own, its latest run only, named « Tâche confiée : … » (Leslie, 12/12 : « quand
 * Djénéba confie une tâche à un autre expert, ce dernier ne reçoit pas la notif, ne crée pas une convo »); its earlier
 * runs sit with the routines, as before (23/11 : « ça crée une nouvelle convo à chaque update »). */
export function railOf(data: readonly SessionSummary[], outcomes: Outcomes): ChatSession[] {
  const latest = new Map<string, SessionSummary>();
  for (const s of data) {
    const task = isBackgroundSession(s) ? taskOf(s) : null;
    if (task && activeAt(s) >= activeAt(latest.get(task) ?? s)) latest.set(task, s);
  }
  return data
    .filter((s) => (isCallSession(s.preview) || !isVoiceSession(s.preview)) && !isMemoryRun(s) && !isSystemSession(s) && !isEmptySession(s))
    .filter((s) => routineOfSession(s) === null || outcomes.get(s.id) === "sent")
    .map((s) => isBackgroundSession(s) ? (() => {
      const task = taskOf(s);
      const name = backgroundName(s);
      return task && latest.get(task) === s
        ? { session_id: s.id, title: name.replace(BACKGROUND_LABEL, HANDED_LABEL), last_active: activeAt(s), routine: null, handed: true }
        : { session_id: s.id, title: s.title ?? null, last_active: activeAt(s), routine: name, background: true };
    })() : ({
      session_id: s.id,
      // A call's conversation is named by its date, not by its transcript's first words.
      title: isCallSession(s.preview) ? callTitle(callStartOf(s.preview) ?? (s.started_at ? s.started_at * (s.started_at < 1e12 ? 1000 : 1) : null)) : sessionTitle(s.title, s.preview),
      last_active: activeAt(s),
      routine: routineOfSession(s),
    }))
    .sort((a, b) => b.last_active - a.last_active);
}

/** The latest routine runs, newest first; a run whose outcome is not read yet is `pending`. */
export function runsOf(data: readonly SessionSummary[], outcomes: Outcomes, max = RUNS_PER_PROFILE): RoutineSession[] {
  // A task handed over rings like a routine's run: a dot on the Expert, a pop-up, a notification (Leslie, 12/12).
  const handed = new Map(railOf(data, outcomes).filter((r) => r.handed).map((r) => [r.session_id, r.title ?? HANDED_LABEL]));
  return data
    .filter((s) => !isMemoryRun(s) && !isSystemSession(s))
    .flatMap((s) => {
      const task = handed.get(s.id);
      if (task) return [{ session_id: s.id, routine: task, last_active: activeAt(s), message_count: s.message_count ?? null, silent: false }];
      const routine = routineOfSession(s);
      if (routine === null) return [];
      const o = outcomes.get(s.id);
      return [{ session_id: s.id, routine, last_active: activeAt(s), message_count: s.message_count ?? null, ...(o ? { silent: o !== "sent" } : { silent: false, pending: true as const }) }];
    })
    .sort((a, b) => b.last_active - a.last_active)
    .slice(0, max);
}

export interface ProfileListing {
  sessions: SessionSummary[];
  outcomes: Map<string, RunOutcome>;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const OUTCOMES = new Set<string>(["sent", "silent", "failed"]);

function listingOf(v: unknown): ProfileListing | null {
  if (!isObj(v)) return null;
  const raw = Array.isArray(v.sessions) ? v.sessions : isObj(v.sessions) && Array.isArray(v.sessions.data) ? v.sessions.data : null;
  if (!raw) return null;
  const sessions = raw.filter((s): s is SessionSummary => isObj(s) && typeof s.id === "string" && s.id.length > 0);
  const r = isObj(v.routines) && isObj(v.routines.outcomes) ? v.routines.outcomes : v.routines;
  const outcomes = new Map<string, RunOutcome>();
  if (isObj(r)) for (const [id, o] of Object.entries(r)) if (typeof o === "string" && OUTCOMES.has(o)) outcomes.set(id, o as RunOutcome);
  return { sessions, outcomes };
}

/** The gateway's `sessions/by-profile` answer (contract §3), by profile; a malformed entry is left out. */
export function parseByProfile(body: unknown): Map<string, ProfileListing> {
  const out = new Map<string, ProfileListing>();
  const data = isObj(body) && isObj(body.data) ? body.data : null;
  if (!data) return out;
  for (const [profile, v] of Object.entries(data)) {
    const l = isProfileId(profile) ? listingOf(v) : null;
    if (l) out.set(profile, l);
  }
  return out;
}

/** The store's key for a space's profile: "" is the instance's own home. */
export const spaceProfile = (profile: string | null | undefined): string => (!profile || profile === DEFAULT_PROFILE ? "" : profile);
