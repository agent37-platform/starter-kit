import "server-only";
import { waitUntil } from "@vercel/functions";
import { workspaceBrand } from "@/lib/app-context";
import { requireUser } from "@/lib/auth";
import { backoffice } from "@/lib/backoffice";
import { catalogueKeyOf, loadCatalogue, matchCatalogue } from "@/lib/catalogue";
import { composioUserId, runMemberTool } from "@/lib/composio";
import { ApiError } from "@/lib/http";
import { MeetingBotError } from "@/lib/meetings/bots";
import type { MeetingLink } from "@/lib/meetings/link";
import { httpsUrl } from "@/lib/meetings/record";
import { miaParams } from "@/lib/meetstream/mia";
import { deployVersion, meetingCallsProvider } from "@/lib/runtime-config";
import { sharedCacheOn, sharedLayer, vercelRuntimeCache } from "@/lib/shared-cache";
import type { AgentRow } from "@/lib/types";
import { caller } from "./access";
import { callAccounts } from "./accounts";
import { salonBotAttributes } from "./bots";
import { callExperts, notetakerIn, type CallExpert, type CallNotetaker } from "./experts";
import { LAUNCH_GAP_MS, launchLimits, MEMBER_LAUNCHES, MEMBER_WINDOW_MS, retryWhenBusy, waitMs } from "./limits";
import { CALL_MAX_MINUTES, createdMeeting, meetingCreateRequest, meetingDeleteRequest, type CallMeetingSource } from "./meeting";
import { watchForNotes } from "./follow";
import { findNotetaker, notesOnce, notesOrder } from "./notes";
import { openMeeting } from "./open-meeting";
import type { OpenerAccount } from "./opening";
import { expertHosts, hostKey } from "./hosts";
import { salonBots, type ExpertHost, type SalonBots, type SalonSpeaker } from "./providers";
import { newCallId, sealCall, ticketName, type CallBot, type CallTicket } from "./ticket";
import { callOver, type CallCalendar, type LaunchView } from "./view";

// Launching a salon call: the calendar that creates the meeting, the launch limits, the meeting opened to guests,
// the salon's Experts joining it, and the launcher's notetaker taking the minutes: speaking too when it is one of
// them, listening only, once one of them is in, otherwise.

const shared = <T>(name: string, ttlS: number) => (sharedCacheOn(process.env) ? sharedLayer<T>(name, ttlS, () => vercelRuntimeCache(deployVersion())) : null);
const limits = launchLimits({ salons: shared<number>("salon-call", LAUNCH_GAP_MS / 1000), members: shared<{ n: number; until: number }>("salon-call-member", MEMBER_WINDOW_MS / 1000) });

/** How long the launch request may keep watching for the first Expert in, under the route's `maxDuration` (300 s). */
const LAUNCH_BUDGET_MS = 270_000;

const botsBusy = (e: unknown): boolean => e instanceof MeetingBotError && e.kind === "busy";

/** What the launch window shows: the calendars the member may create the meeting with, and their notetaker. */
export async function callSetup(salon: string): Promise<{ calendars: CallCalendar[]; notes: CallNotetaker | null }> {
  const { token, row } = await caller(salon, false);
  const [{ calendars }, notetaker] = await Promise.all([callAccounts(row), backoffice.buzz(token).then((overview) => findNotetaker(row, overview))]);
  return { calendars, notes: notetaker ? { profil: notetaker.profil, name: notetaker.name, membre: notetaker.membre } : null };
}

function pickCalendar(calendars: CallCalendar[], account: unknown): CallCalendar {
  if (!calendars.length) throw new ApiError(409, "no_calendar", "Connectez Google Agenda ou Outlook pour lancer un appel.");
  if (typeof account === "string") {
    const chosen = calendars.find((c) => c.account === account);
    if (!chosen) throw new ApiError(409, "choose_calendar", "Cet agenda n’est plus connecté. Choisissez-en un autre.");
    return chosen;
  }
  if (calendars.length > 1) throw new ApiError(409, "choose_calendar", "Choisissez l’agenda qui crée la réunion.");
  return calendars[0];
}

/** Holds the salon and counts the launch for the member; returns what frees the salon. */
async function holdLaunch(salon: string, row: AgentRow, now: number): Promise<() => Promise<void>> {
  const hold = await limits.hold(salon, `${row.workspace_id}\n${row.owner_user_id}`, now);
  if (hold.ok) return hold.release;
  if (hold.reason === "salon") throw new ApiError(429, "call_starting", "Un appel vient d’être lancé dans ce salon.");
  const minutes = Math.max(1, Math.ceil(hold.retryAfter / 60));
  throw new ApiError(429, "rate_limited", `Vous avez lancé ${MEMBER_LAUNCHES} appels en une heure. Réessayez dans ${minutes} minute${minutes > 1 ? "s" : ""}.`);
}

/** The meeting, created now on the member's calendar (one of their own connected calendars). */
async function createMeeting(row: AgentRow, calendar: CallCalendar, title: string, now: number): Promise<{ link: MeetingLink; eventId: string | null }> {
  const { slug, args } = meetingCreateRequest(calendar.toolkit, now, title);
  const run = await runMemberTool(composioUserId(row), calendar.account, slug, args);
  const created = run.ok ? createdMeeting(calendar.toolkit, run.data) : null;
  if (created) return created;
  console.error(`[salon-call] meeting: ${slug}:`, run.ok ? "no meeting link in the created event" : (run.error?.slice(0, 300) ?? "refused"));
  throw new ApiError(
    502,
    "meeting_failed",
    calendar.toolkit === "outlook"
      ? "La réunion Teams n’a pas pu être créée. Teams demande un compte Microsoft 365 professionnel."
      : "La réunion Meet n’a pas pu être créée dans votre agenda. Réessayez dans un instant.",
  );
}

/** Removes the event of a call that could not start; false when it stays in the member's calendar (logged). */
async function removeMeeting(row: AgentRow, calendar: CallCalendar, eventId: string | null): Promise<boolean> {
  if (!eventId) return false;
  const { slug, args } = meetingDeleteRequest(calendar.toolkit, eventId);
  try {
    const run = await runMemberTool(composioUserId(row), calendar.account, slug, args);
    if (run.ok) return true;
    console.error(`[salon-call] remove meeting: ${slug}:`, run.error?.slice(0, 300) ?? "refused");
  } catch (e) {
    console.error(`[salon-call] remove meeting: ${slug}:`, e instanceof Error ? e.message : e);
  }
  return false;
}

const meetingFate = (removed: boolean): string => (removed ? "la réunion est retirée de votre agenda" : "supprimez la réunion de votre agenda");

interface CallMeeting {
  link: MeetingLink;
  /** True once guests enter it without admission. */
  opened: boolean;
  /** Undoes what the launch did to the meeting; returns what became of it, null when the launch did nothing to it. */
  undo: () => Promise<string | null>;
}

/** A meeting created now on the member's calendar, opened to guests when the member has an account for it. */
async function newMeeting(row: AgentRow, calendar: CallCalendar, openers: readonly OpenerAccount[], title: string, now: number): Promise<CallMeeting> {
  const { link, eventId } = await createMeeting(row, calendar, title, now);
  const opened = await openMeeting(row, calendar, openers, link);
  return { link, opened, undo: async () => meetingFate(await removeMeeting(row, calendar, eventId)) };
}

/** A meeting the member already has, used as it is: its access is not changed, so the Experts wait to be admitted. */
const givenMeeting = (link: MeetingLink): CallMeeting => ({ link, opened: false, undo: async () => null });

/** What makes the call's meeting once the launch is held; the chosen calendar is checked first, before anything is held. */
async function meetingMaker(row: AgentRow, source: CallMeetingSource): Promise<(title: string, now: number) => Promise<CallMeeting>> {
  if (source.kind === "existing") return async () => givenMeeting(source.link);
  const { calendars, openers } = await callAccounts(row);
  const calendar = pickCalendar(calendars, source.account);
  return (title, now) => newMeeting(row, calendar, openers, title, now);
}

const withFate = (fate: string | null): string => (fate ? ` et ${fate}` : "");

type ExpertContext = {
  link: string;
  workspace: string;
  salon: string;
  salonName: string;
  call: string;
  at: number;
  by: string;
  company: string | null;
  external: boolean;
  /** The site the launch was asked from: where a voice page is served. */
  origin: string;
  bots: SalonBots;
  /** Where each Expert answers through a voice page (`hostKey`); empty at MeetStream. */
  hosts: ReadonlyMap<string, ExpertHost>;
};

/** An Expert who speaks in the call: its catalogue entry, the values of its prompt, its picture. */
async function speakerOf(expert: CallExpert, ctx: ExpertContext): Promise<SalonSpeaker> {
  const entry = matchCatalogue((await loadCatalogue()).experts, expert.profil);
  const pronoun = entry?.pronoun ?? null;
  const word = pronoun === "il" ? "Expert IA" : "Experte IA";
  const params = miaParams({
    expertName: expert.name,
    expertRole: entry?.title ? `${word}, ${entry.title}` : word,
    owner: expert.owner,
    company: ctx.company,
    salon: ctx.salonName,
    external: ctx.external,
  });
  return {
    expert: { key: entry?.key ?? catalogueKeyOf(expert.profil), name: expert.name, pronoun },
    params,
    host: ctx.hosts.get(hostKey(expert)) ?? null,
    imageUrl: httpsUrl(entry?.avatarUrl ?? null),
    portraitUrl: httpsUrl(entry?.portraitUrl ?? null),
    call: ctx.call,
    at: ctx.at,
    origin: ctx.origin,
  };
}

async function joinExpert(expert: CallExpert, ctx: ExpertContext): Promise<CallBot> {
  const speaker = await speakerOf(expert, ctx);
  const { params } = speaker;
  const owner = expert.owner ? ` de ${params.owner}` : "";
  const id = await ctx.bots.join(speaker, {
    link: ctx.link,
    message: `Bonjour, je suis ${params.expert_name}, ${params.expert_role}${owner}. Je réponds quand on dit mon nom. Pour me faire sortir, retirez-moi de la réunion.`,
    attributes: salonBotAttributes({ workspace: ctx.workspace, salon: ctx.salon, call: ctx.call, by: ctx.by, expert: expert.profil }),
    maxSeconds: CALL_MAX_MINUTES * 60,
  });
  return { id, name: ticketName(expert.name), owner: expert.owner ? ticketName(expert.owner) : null, profile: expert.profil };
}

/** The ticket sealed; if it cannot be, the call is undone (bots out, created event removed), since no member could follow it. */
async function sealedOrUndone(key: Buffer, ticket: CallTicket, undoMeeting: () => Promise<string | null>): Promise<string> {
  try {
    return sealCall(key, ticket);
  } catch (e) {
    console.error("[salon-call] seal:", e instanceof Error ? e.message : e);
    const bots = salonBots(ticket.provider);
    const out = await Promise.allSettled(ticket.bots.map((b) => bots.remove(b.id)));
    out.forEach((r, i) => r.status === "rejected" && console.error(`[salon-call] undo ${ticket.bots[i].id}:`, r.reason instanceof Error ? r.reason.message : r.reason));
    throw new ApiError(500, "call_failed", `L’appel n’a pas pu être lancé : les Experts sont sortis de la réunion${withFate(await undoMeeting())}. Réessayez.`);
  }
}

/**
 * Launches a call, only with at least one Expert of the salon in it. The meeting is either created now on the
 * member's calendar and opened to guests when the member has an account for it (`openMeeting`), or one the member
 * already has (`source.kind === "existing"`), used as it is. Then one bot per Expert of the salon (`keys`, the
 * salon's relay keys as the browser reads them). The launcher's notetaker takes the minutes through its own
 * service: when it is one of the salon's Experts, its one bot joins now and also speaks (`notesOnce` with its
 * voice); otherwise it goes in, listening only, once an Expert is in the meeting (`watchForNotes`, then the
 * members' follow). If no Expert could join, the call is not launched and a created event is removed. Returns the
 * sealed ticket the call message carries.
 */
export async function launchCall(salon: string, input: { keys: string[]; source: CallMeetingSource; origin: string }): Promise<{ ticket: string; view: LaunchView }> {
  const started = Date.now();
  const { source } = input;
  const { token, row, key } = await caller(salon, true);
  const { user } = await requireUser();
  const [overview, makeMeeting, brand] = await Promise.all([backoffice.buzz(token), meetingMaker(row, source), workspaceBrand(row.workspace_id).catch(() => null)]);
  const { kept } = callExperts(overview.annuaire, input.keys);
  const salonName = overview.salons.find((s) => s.id === salon)?.nom?.trim() || "Salon";
  const notetaker = await findNotetaker(row, overview);
  const voiced = notetakerIn(kept, notetaker);
  const speakers = voiced ? kept.filter((e) => e !== voiced) : kept;
  const now = Date.now();
  const release = await holdLaunch(salon, row, now);
  let meeting: CallMeeting;
  try {
    meeting = await makeMeeting(salonName, now);
  } catch (e) {
    await release();
    throw e;
  }
  const { link, opened } = meeting;
  const undoMeeting = meeting.undo;
  const call = newCallId();
  const by = row.owner_user_id!;
  const provider = meetingCallsProvider();
  const hosts = provider === "recall" ? expertHosts(row, overview, kept) : new Map<string, ExpertHost>();
  const ctx: ExpertContext = {
    link: link.url,
    workspace: row.workspace_id,
    salon,
    salonName,
    call,
    at: now,
    by,
    company: brand?.name ?? null,
    external: Boolean(overview.salonsAvecInvites?.includes(salon)),
    origin: input.origin,
    bots: salonBots(provider),
    hosts,
  };
  const notes = notetaker ? notesOrder(row, user, notetaker, brand, salonName, voiced !== null) : null;
  const [results, voicedNotes] = await Promise.all([
    Promise.allSettled(speakers.map((expert) => retryWhenBusy(() => joinExpert(expert, ctx), botsBusy, waitMs))),
    voiced ? notesOnce({ call, workspace: row.workspace_id, link: link.url, notes }, async () => ctx.bots.voice(await speakerOf(voiced, ctx))) : null,
  ]);
  const bots: CallBot[] = [];
  const failed: string[] = [];
  results.forEach((r, i) => {
    if (r.status === "fulfilled") return bots.push(r.value);
    failed.push(ticketName(speakers[i].name));
    const e = r.reason;
    console.error(`[salon-call] bot for ${speakers[i].profil}:`, e instanceof MeetingBotError ? `${e.kind} ${e.message}` : e instanceof Error ? e.message : e);
  });
  if (!bots.length && voicedNotes?.state !== "joined") {
    const fate = await undoMeeting();
    await release();
    throw new ApiError(502, "no_expert_joined", `Aucun Expert n’a pu rejoindre l’appel : il n’est pas lancé${withFate(fate)}. Réessayez dans un instant.`);
  }
  const ticket: CallTicket = { workspace: row.workspace_id, salon, call, link: link.url, by, at: now, bots, failed, notes, provider };
  const sealed = await sealedOrUndone(key, ticket, undoMeeting);
  waitUntil(watchForNotes(ticket, started + LAUNCH_BUDGET_MS).catch((e) => console.error("[salon-call] notes watch:", e instanceof Error ? e.message : e)));
  const arriving = bots.map((b) => ({ ...b, state: "arriving" as const }));
  return {
    ticket: sealed,
    view: {
      link: ticket.link,
      at: now,
      bots: arriving,
      failed,
      over: callOver(arriving, now, Date.now()),
      notes: notes ? (voicedNotes ?? { name: notes.name, state: "waiting", problem: null }) : null,
      opened,
    },
  };
}
