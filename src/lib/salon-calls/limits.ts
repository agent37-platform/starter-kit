// Launch limits of salon calls: one launch per salon per minute, a few per member per hour. Kept in this server
// instance and, when given, in a store the instances share (read, then write: best effort). Pure: tested.
import { rateWindow, sharedWindow } from "../guest-access.ts";

export const LAUNCH_GAP_MS = 60_000;
export const MEMBER_LAUNCHES = 6;
export const MEMBER_WINDOW_MS = 60 * 60_000;
const MAX_SALONS = 5000;

type Window = { n: number; until: number };

export interface LimitStore<T> {
  read(key: string): Promise<T | undefined>;
  write(key: string, value: T): Promise<void>;
  drop(key: string): Promise<void>;
}

export type LaunchHold = { ok: true; release(): Promise<void> } | { ok: false; reason: "salon" | "member"; retryAfter: number };

/**
 * `hold(salon, member, now)`: the salon is held for `LAUNCH_GAP_MS` and the launch counts for the member;
 * `release` frees the salon (a launch that failed before any Expert joined). A hold refused for the salon counts nothing
 * for the member; a launch released still counts for the member.
 */
export function launchLimits(shared: { salons: LimitStore<number> | null; members: LimitStore<Window> | null }) {
  const salons = new Map<string, number>();
  const local = rateWindow(MEMBER_LAUNCHES, MEMBER_WINDOW_MS);
  const across = shared.members ? sharedWindow(shared.members, MEMBER_LAUNCHES, MEMBER_WINDOW_MS) : null;
  const salonKey = (salon: string) => `salon-call:${salon}`;
  const memberKey = (member: string) => `salon-call-member:${member}`;

  const heldUntil = (at: unknown, now: number): number | null =>
    typeof at === "number" && Number.isFinite(at) && now - at < LAUNCH_GAP_MS ? at + LAUNCH_GAP_MS : null;
  const bySalon = (until: number, now: number): LaunchHold => ({ ok: false, reason: "salon", retryAfter: Math.ceil((until - now) / 1000) });

  return {
    /** The salon is reserved in this instance before the first wait, so two launches here never both pass. */
    async hold(salon: string, member: string, now: number): Promise<LaunchHold> {
      for (const [s, at] of salons) if (now - at >= LAUNCH_GAP_MS || salons.size > MAX_SALONS) salons.delete(s);
      const here = heldUntil(salons.get(salon), now);
      if (here !== null) return bySalon(here, now);
      salons.set(salon, now);
      const undo = () => {
        if (salons.get(salon) === now) salons.delete(salon);
      };
      try {
        const there = heldUntil(await shared.salons?.read(salonKey(salon)), now);
        if (there !== null) return undo(), bySalon(there, now);
        const mine = local(memberKey(member), now);
        if (!mine.ok) return undo(), { ok: false, reason: "member", retryAfter: mine.retryAfter };
        const theirs = across ? await across(memberKey(member), now) : ({ ok: true } as const);
        if (!theirs.ok) return undo(), { ok: false, reason: "member", retryAfter: theirs.retryAfter };
        await shared.salons?.write(salonKey(salon), now);
      } catch (e) {
        undo();
        throw e;
      }
      return {
        ok: true,
        release: async () => {
          undo();
          await shared.salons?.drop(salonKey(salon));
        },
      };
    },
  };
}

/** MeetStream creates 5 bots a minute at most on a prepaid account; a call may need more (its Experts and the notetaker). */
export const BUSY_RETRY_MS = 61_000;

/** `run`, and once more after `BUSY_RETRY_MS` when MeetStream refused it for that limit (`busy`). */
export async function retryWhenBusy<T>(run: () => Promise<T>, busy: (e: unknown) => boolean, wait: (ms: number) => Promise<void>): Promise<T> {
  try {
    return await run();
  } catch (e) {
    if (!busy(e)) throw e;
    await wait(BUSY_RETRY_MS);
    return run();
  }
}

export const waitMs = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
