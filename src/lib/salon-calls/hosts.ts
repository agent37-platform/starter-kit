import "server-only";
import { myMember, type BuzzOverview } from "@/lib/buzz";
import { isProfileId } from "@/lib/profile-id";
import type { AgentRow } from "@/lib/types";
import type { CallExpert } from "./experts";
import type { ExpertHost } from "./providers";

// Where each Expert of a salon call answers when its bot speaks through a voice page: the launcher's own Experts, on
// the launcher's instance, with that profile installed there. A colleague's Expert has no host: a member reaches only
// their own Experts, so a colleague's does not join through a voice page.

export const hostKey = (expert: Pick<CallExpert, "membre" | "profil">): string => `${expert.membre}\n${expert.profil}`;

/** The hosts of `experts`, by `hostKey`: the launcher's own Experts only; any other has none (logged). */
export function expertHosts(row: AgentRow, overview: Pick<BuzzOverview, "annuaire" | "appareils">, experts: readonly CallExpert[]): Map<string, ExpertHost> {
  const hosts = new Map<string, ExpertHost>();
  const me = myMember([...overview.annuaire], overview.appareils.map((d) => d.cle));
  const installed = Array.isArray(row.profiles) && row.profiles.length ? row.profiles : null;
  for (const expert of experts) {
    const own = me !== null && expert.membre === me;
    if (own && row.owner_user_id && isProfileId(expert.profil) && (!installed || installed.includes(expert.profil))) {
      hosts.set(hostKey(expert), { instance: row.agent37_id, profile: expert.profil, user: row.owner_user_id });
    } else {
      console.error(`[salon-call] no voice host for ${expert.profil}: ${own ? "not installed on the launcher's instance" : "a colleague's Expert"}`);
    }
  }
  return hosts;
}
