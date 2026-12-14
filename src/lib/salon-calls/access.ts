import "server-only";
import { backofficeAgentRow, requireBackofficeToken } from "@/lib/auth";
import { backoffice } from "@/lib/backoffice";
import { ApiError } from "@/lib/http";
import { memo } from "@/lib/memo";
import { resolverToken } from "@/lib/runtime-config";
import type { AgentRow } from "@/lib/types";
import { callKey, openCall, type CallTicket } from "./ticket";

// Who may act on a salon's call: a signed-in member of the salon, on a deployment that can seal tickets.

const UNAVAILABLE = "Les appels ne sont pas disponibles.";
const SALON_ID = /^[0-9a-f-]{36}$/;

// Membership kept 30 s for reads (calendars, status poll); launching, taking out and ending check it each time (`fresh`).
const members = memo<true>({ ttlMs: 30_000, maxEntries: 2000 });

export interface Caller {
  token: string;
  row: AgentRow;
  key: Buffer;
}

export async function caller(salon: string, fresh: boolean): Promise<Caller> {
  if (!SALON_ID.test(salon)) throw new ApiError(404, "not_found", "Ce salon est introuvable.");
  const token = await requireBackofficeToken(UNAVAILABLE);
  const key = callKey(resolverToken());
  if (!key) throw new ApiError(404, "not_found", UNAVAILABLE);
  const row = await backofficeAgentRow();
  if (!row?.owner_user_id) throw new ApiError(401, "unauthorized", "Connectez-vous pour continuer.");
  // The back office answers a salon's deliverables to its members only, checked on the relay.
  const member = `${row.owner_user_id}\n${salon}`;
  if (fresh) members.drop(member);
  await members.get(member, async () => {
    await backoffice.buzzSalonDeliverables(token, salon);
    return true;
  });
  return { token, row, key };
}

/** The call a ticket describes, if it is this salon's, of the caller's workspace, and not expired. */
export async function openedTicket(salon: string, raw: unknown, fresh: boolean): Promise<CallTicket> {
  const { key, row } = await caller(salon, fresh);
  const ticket = openCall(key, raw, Date.now());
  if (!ticket || ticket.salon !== salon || ticket.workspace !== row.workspace_id) throw new ApiError(404, "not_found", "Cet appel est terminé.");
  return ticket;
}
