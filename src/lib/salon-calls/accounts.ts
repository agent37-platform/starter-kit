import "server-only";
import { accountState } from "@/lib/connection-accounts";
import { integrations } from "@/lib/integrations";
import type { AgentRow } from "@/lib/types";
import { isOpenerToolkit, pickOpener, type OpenerAccount } from "./opening";
import type { CallCalendar } from "./view";

// The member's connected accounts a salon call uses, read once: the calendars that create the meeting, and the
// Google Meet or Microsoft Teams accounts that open it to the Experts' bots.

const CALENDAR_LABEL = { googlecalendar: "Google Agenda", outlook: "Outlook" } as const;
const isCalendar = (v: unknown): v is CallCalendar["toolkit"] => v === "googlecalendar" || v === "outlook";

export interface CallAccounts {
  calendars: CallCalendar[];
  openers: OpenerAccount[];
}

/** Only on an instance wired to Yelema's Composio (the member's own accounts); none otherwise. */
export async function callAccounts(row: AgentRow): Promise<CallAccounts> {
  if (!row.apps_token_hash) return { calendars: [], openers: [] };
  const { connections } = await integrations.connections(row);
  const active = connections.filter((c) => c.id && accountState(c) === "active");
  const openers = active.flatMap((c): OpenerAccount[] => {
    const toolkit = c.toolkitSlug?.toLowerCase();
    return isOpenerToolkit(toolkit) ? [{ toolkit, account: c.id, email: c.email ?? null }] : [];
  });
  const calendars = active.flatMap((c): CallCalendar[] => {
    const toolkit = c.toolkitSlug?.toLowerCase();
    if (!isCalendar(toolkit)) return [];
    const email = c.email ?? null;
    return [{ toolkit, account: c.id, label: CALENDAR_LABEL[toolkit], email, opens: pickOpener(openers, { toolkit, email }) !== null }];
  });
  return { calendars, openers };
}
