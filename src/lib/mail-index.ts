// « Mes e-mails indexés sur mon espace » (écran Connecteurs) : the back office keeps the member's choice and poses or
// erases the copy on the member's own instance (`/app/integrations/mail-index`). Shared by the BFF route and the switch.
import type { IntegrationConnection } from "./types.ts";

/** `available`: the member's own instance (not a team or company seat); `mailboxes`: Gmail/Outlook accounts it knows. */
export type MailIndexView = { enabled: boolean; mailboxes: number; available: boolean };

const MAILBOX_TOOLKITS = new Set(["gmail", "outlook"]);

/** Active Gmail/Outlook connections in the Connecteurs list: the switch shows only with one. */
export function activeMailboxes(conns: readonly IntegrationConnection[]): number {
  return conns.filter((c) => MAILBOX_TOOLKITS.has((c.toolkitSlug || "").toLowerCase()) && (c.status || "").toUpperCase() === "ACTIVE" && !c.isDisabled).length;
}

export const showMailIndex = (v: MailIndexView | null, mailboxes: number): v is MailIndexView => !!v && v.available && mailboxes > 0;

/** The PUT body, or null when `enabled` is not a boolean. */
export function parseMailIndexBody(body: Record<string, unknown>): { enabled: boolean } | null {
  return typeof body.enabled === "boolean" ? { enabled: body.enabled } : null;
}
