import "server-only";
import { waitUntil } from "@vercel/functions";
import type { SessionUser } from "@/lib/auth";
import type { BuzzOverview } from "@/lib/buzz";
import { loadCatalogue, matchCatalogue } from "@/lib/catalogue";
import { ApiError } from "@/lib/http";
import { isHexColor } from "@/lib/meetings/minutes-palette";
import { isNotetaker } from "@/lib/meetings/notetaker";
import { httpsUrl } from "@/lib/meetings/record";
import { meetings, type BotVoice, type Defer, type MeetingOrigin, type MeetingRequester } from "@/lib/meetings/service";
import { memo } from "@/lib/memo";
import { resolveProfile } from "@/lib/profiles";
import { deployVersion } from "@/lib/runtime-config";
import { sharedCacheOn, sharedLayer, vercelRuntimeCache } from "@/lib/shared-cache";
import type { AgentRow } from "@/lib/types";
import { launcherNotetaker, type CallNotetaker } from "./experts";
import { retryWhenBusy, waitMs } from "./limits";
import { ticketName, type CallTicket, type TicketNotes } from "./ticket";
import { CALL_HOURS, type CallNotes } from "./view";

// The minutes of a salon call: the launcher's notetaker joins the meeting through its own service, as for any
// meeting it is sent to, and writes its minutes there. In the salon, it joins at the launch and also speaks, with a
// salon Expert's voice; out of it, it joins once an Expert of the salon is in the meeting and only listens.

export type Brand = { name: string | null; logoUrl: string | null; color: string | null } | null;

/** The launcher's notetaker: as the directory lists it, and its profile on the launcher's instance. */
export type FoundNotetaker = CallNotetaker & { profile: string };

const defer: Defer = (task) =>
  waitUntil(
    task().catch((e) => {
      console.error("[salon-call] notetaker deferred task:", e instanceof Error ? e.message : e);
    }),
  );

/** The launcher's notetaker, installed on their instance (`profile`), as the directory lists it; null when they have none. */
export async function findNotetaker(row: AgentRow, overview: Pick<BuzzOverview, "annuaire" | "appareils">): Promise<FoundNotetaker | null> {
  const catalogue = (await loadCatalogue()).experts;
  const found = launcherNotetaker(
    overview.annuaire,
    overview.appareils.map((d) => d.cle),
    (profil, nom) => {
      const entry = matchCatalogue(catalogue, profil);
      return isNotetaker(profil, nom, entry?.key, entry?.name);
    },
  );
  if (!found) return null;
  try {
    return { ...found, profile: await resolveProfile(row, found.profil) };
  } catch (e) {
    if (e instanceof ApiError) return null;
    throw e;
  }
}

const MAX_EMAIL = 254;
const MAX_COLOR = 16;
const MAX_LOGO = 2048;
const nameOrNull = (v: string | null | undefined): string | null => (v?.trim() ? ticketName(v) : null);

/** What sending the launcher's notetaker later takes, kept in the call's ticket. */
export function notesOrder(row: AgentRow, user: SessionUser, notetaker: FoundNotetaker, brand: Brand, salonName: string, speaks: boolean): TicketNotes {
  const logo = httpsUrl(brand?.logoUrl ?? null);
  const color = isHexColor(brand?.color ?? null) ? (brand?.color ?? null) : null;
  return {
    agent: row.agent37_id,
    profile: notetaker.profile,
    user: user.id,
    name: ticketName(notetaker.name),
    salon: nameOrNull(salonName),
    speaks,
    requester: {
      name: nameOrNull(user.name),
      email: user.email && user.email.length <= MAX_EMAIL ? user.email : null,
      company: nameOrNull(brand?.name),
      logo: logo && logo.length <= MAX_LOGO ? logo : null,
      color: color && color.length <= MAX_COLOR ? color : null,
    },
  };
}

/** What the notetaker's sending reads from the call. */
type NotesCall = Pick<CallTicket, "call" | "workspace" | "link" | "notes">;

/**
 * Sends the notetaker into the call's meeting; the minutes follow its usual course, the meeting marked as the
 * salon's in the notetaker's list. With `voice` (read here, so that its failure counts as the notetaker's), the
 * same bot also speaks. Already there counts as joined.
 */
async function sendNotes(call: NotesCall, notes: TicketNotes, voice?: () => Promise<BotVoice>): Promise<CallNotes> {
  const requester: MeetingRequester = notes.requester;
  const scope = { agentId: notes.agent, profile: notes.profile, userId: notes.user, workspace: call.workspace };
  const origin: MeetingOrigin | null = notes.salon ? { kind: "salon", name: notes.salon } : null;
  try {
    const options = { origin, voice: voice ? await voice() : null };
    await retryWhenBusy(() => meetings.start(scope, call.link, requester, defer, options), (e) => e instanceof ApiError && e.code === "busy", waitMs);
    return { name: notes.name, state: "joined", problem: null };
  } catch (e) {
    if (e instanceof ApiError && e.code === "already_joined") return { name: notes.name, state: "joined", problem: null };
    console.error("[salon-call] notetaker:", e instanceof Error ? e.message : e);
    return { name: notes.name, state: "failed", problem: e instanceof ApiError ? e.message : null };
  }
}

const NOTES_KEEP_S = CALL_HOURS * 3600;
const sentNotes = memo<CallNotes>({ ttlMs: NOTES_KEEP_S * 1000, maxEntries: 2000 });
const sharedNotes = sharedCacheOn(process.env) ? sharedLayer<CallNotes>("salon-call-notes", NOTES_KEEP_S, () => vercelRuntimeCache(deployVersion())) : null;
const notesKey = (call: NotesCall) => `notes:${call.call}`;

/** Where the notetaker stands for this call: as sent by this server or another, else waiting. */
export async function notesState(call: NotesCall): Promise<CallNotes | null> {
  if (!call.notes) return null;
  const known = sentNotes.peek(call.call) ?? (await sharedNotes?.read(notesKey(call)));
  return known ?? { name: call.notes.name, state: "waiting", problem: null };
}

/**
 * Sends the notetaker once per call, whoever asks first: one send in flight per server, and a mark the servers share
 * (written before sending, best effort). Its service also refuses a second bot in the same meeting. A notetaker that
 * speaks is sent by the launch only, with its `voice`: anywhere else, its state is only read.
 */
export async function notesOnce(call: NotesCall, voice?: () => Promise<BotVoice>): Promise<CallNotes | null> {
  const notes = call.notes;
  if (!notes) return null;
  if (notes.speaks && !voice) return notesState(call);
  const known = sentNotes.peek(call.call) ?? (await sharedNotes?.read(notesKey(call)));
  if (known) return known;
  return sentNotes.get(call.call, async () => {
    await sharedNotes?.write(notesKey(call), { name: notes.name, state: "joined", problem: null });
    const outcome = await sendNotes(call, notes, voice);
    await sharedNotes?.write(notesKey(call), outcome);
    return outcome;
  });
}
