// While the team ships an update the experts answer slower, then the open page runs old code. The
// app reads one small status: `maintenance` (switched on by the back office before a push, off
// after) and the deployment's `version`. From them, what the member sees.

/** How often a visible page asks; hidden, never, and once when it shows again if a tick was due. */
// 60 s (was 150 s): an update of the Experts can be short, and was over before some pages saw it (Leslie, 06/11).
export const DEPLOY_POLL_MS = 60_000;

/** A planned maintenance, announced from 48 h before `startsAt` until `endsAt` (epoch ms). */
export interface PlannedMaintenance {
  startsAt: number;
  endsAt: number;
}

/** What the back office says of the platform: an update running now, a maintenance ahead. */
export interface PlatformState {
  maintenance: boolean;
  planned: PlannedMaintenance | null;
}

export interface DeployStatus extends PlatformState {
  version: string;
}

/**
 * `maintenance`: the banner, « Mise à jour » on the expert, a held reply said to be received.
 * `updated`: the update is over and this page runs the previous version, « Actualiser ».
 * `done`: the update this page saw is over and the page is current (an update of the Experts only):
 * said until the member closes it, so it is not missed (Leslie, 06/11).
 */
export type DeployPhase = "idle" | "maintenance" | "updated" | "done";

/** `loaded` is the version the page started with, `current` what the server says now. */
export function deployPhase(loaded: string | null, current: DeployStatus | null): DeployPhase {
  if (!current) return "idle";
  if (current.maintenance) return "maintenance";
  if (loaded && current.version !== loaded) return "updated";
  return "idle";
}

/** Anything but a well-formed answer counts as "nothing to say": never a banner on a guess. */
export function parseDeployStatus(data: unknown): DeployStatus | null {
  if (!data || typeof data !== "object") return null;
  const { version, maintenance, planned } = data as { version?: unknown; maintenance?: unknown; planned?: unknown };
  if (typeof version !== "string" || !version) return null;
  return { version, maintenance: maintenance === true, planned: parsePlanned(planned) };
}

function parsePlanned(data: unknown): PlannedMaintenance | null {
  if (!data || typeof data !== "object") return null;
  const { startsAt, endsAt } = data as { startsAt?: unknown; endsAt?: unknown };
  return startsAt && typeof startsAt === "number" && typeof endsAt === "number" && endsAt > startsAt ? { startsAt, endsAt } : null;
}

/** The back office's `platform` block (ISO strings). A missing or malformed `plannedMaintenance` is none. */
export function parsePlatform(data: unknown): PlatformState {
  const { maintenance, plannedMaintenance: p } = (data && typeof data === "object" ? data : {}) as { maintenance?: unknown; plannedMaintenance?: unknown };
  const { startsAt, endsAt } = (p && typeof p === "object" ? p : {}) as { startsAt?: unknown; endsAt?: unknown };
  const at = (v: unknown) => (typeof v === "string" ? Date.parse(v) : NaN);
  return { maintenance: maintenance === true, planned: parsePlanned({ startsAt: at(startsAt), endsAt: at(endsAt) }) };
}

export interface PlannedNotice {
  /** The maintenance's own key, under which a closing is remembered. */
  key: string;
  text: string;
}

/** The planned-maintenance banner, or null: none during an update (it has the strip) nor after the end.
 *  `timeZone` for tests; the member's own otherwise. */
export function plannedNotice(planned: PlannedMaintenance | null, now: number, timeZone?: string): PlannedNotice | null {
  if (!planned || now >= planned.endsAt) return null;
  const time = (at: number) => new Date(at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone });
  const key = new Date(planned.startsAt).toISOString();
  if (now >= planned.startsAt) return { key, text: `Maintenance en cours jusqu’à ${time(planned.endsAt)}.` };
  const day = new Date(planned.startsAt).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone });
  return { key, text: `Maintenance prévue le ${day} de ${time(planned.startsAt)} à ${time(planned.endsAt)} : l’app sera indisponible quelques instants.` };
}
