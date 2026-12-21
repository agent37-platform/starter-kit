import "server-only";
import { backoffice } from "@/lib/backoffice";
import { parsePlatform, type DeployStatus, type PlatformState } from "@/lib/deploy-status";
import { memo } from "@/lib/memo";
import { authViaBackoffice, backofficeUrl, deployVersion } from "@/lib/runtime-config";
import { readSession } from "@/lib/session";
import { pinnedWorkspaceId } from "@/lib/tenant";

// Whether an update is running (the back office's switch), a maintenance ahead, and which deployment
// answers. A back office that does not answer means "nothing running": never a banner on a guess.
const statuses = memo<PlatformState>({ ttlMs: 30_000, maxEntries: 500, maxFlightMs: 6_000 });
const QUIET: PlatformState = { maintenance: false, planned: null };

/** `known`: the platform block already read with the tab's bootstrap. */
export async function deployStatus(known?: PlatformState): Promise<DeployStatus> {
  let state = QUIET;
  if (authViaBackoffice() && backofficeUrl()) {
    try {
      const workspace = (await pinnedWorkspaceId()) ?? "";
      if (known !== undefined) statuses.put(workspace, known);
      // Signed in, the answer adds this client's own maintenances; without a session it is kept apart.
      const token = (await readSession())?.accessToken;
      const key = token ? workspace : `${workspace}:public`;
      state = await statuses.get(key, async () => parsePlatform(await backoffice.platformStatus(token)));
    } catch {
      // Silent on purpose.
    }
  }
  return { version: deployVersion(), ...state };
}
