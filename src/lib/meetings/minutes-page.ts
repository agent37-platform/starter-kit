import "server-only";
import { branding } from "@/config/branding";
import { ApiError } from "@/lib/http";
import type { MeetingScope } from "./drive";
import { minutesFrameHtml } from "./frame-html";
import { writtenMeeting } from "./meeting-store";

// Its own sandbox (opaque origin: no cookie, no app call); its one script dates the times in the reader's zone.
export const MINUTES_PAGE_CSP =
  "sandbox allow-scripts allow-popups; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src https: data:; font-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'";

/** The minutes as a page, built from `compte-rendu.json` on the instance: nothing is published anywhere. */
export async function minutesPage(scope: MeetingScope, id: string): Promise<string> {
  const { record, minutes } = await writtenMeeting(scope, id);
  if (!minutes) throw new ApiError(409, "not_ready", "Le compte rendu n’est pas encore prêt.");
  return minutesFrameHtml(minutes, record, branding.appName);
}
