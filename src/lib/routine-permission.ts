import "server-only";
import { backoffice, BackofficeError } from "@/lib/backoffice";
import { hermesCron } from "@/lib/hermes-cron";
import { ApiError } from "@/lib/http";
import { routinesOf } from "@/lib/routine-store";
import { CONSIGNE_CHANGED, consigneSha256, envelopeOf, permissionBody, type Envelope, type PermissionChoice } from "@/lib/routine-sends";
import { authViaBackoffice } from "@/lib/runtime-config";
import { readSession } from "@/lib/session";

/** Only Hermes routines carry an agreement to send (Claude Code's are out of this plan). */
export async function assertHermesRoutines(agentId: string): Promise<void> {
  if ((await routinesOf(agentId)) !== hermesCron) throw new ApiError(409, "unsupported", "Cet Expert ne sait pas encore envoyer seul en routine.");
}

/** The back office's signature of the member's « once » on a parked send (the instance runs nothing unsigned). */
export async function signedApproval(a: { profile: string; sendId: string; fingerprint: string }): Promise<Envelope> {
  return envelopeFrom(await backoffice.approvePendingSend(await memberToken(), { profil: a.profile, id: a.sendId, fingerprint: a.fingerprint }));
}

async function memberToken(): Promise<string> {
  const session = authViaBackoffice() ? await readSession() : null;
  if (!session) throw new ApiError(409, "unsupported", "L’accord d’envoi n’est pas disponible ici.");
  return session.accessToken;
}

function envelopeFrom(raw: unknown): Envelope {
  const envelope = envelopeOf(raw);
  if (!envelope) {
    console.error("[pending-sends] back office answered without an envelope");
    throw new ApiError(502, "upstream_error", "L’accord n’a pas pu être signé. Réessayez dans un instant.");
  }
  return envelope;
}

/**
 * The back office's signed agreement for one routine. `consigneSha256`: the prompt the member was shown (window).
 * A card (« Toujours ») shows the send, not the prompt: without the hash the parked send carries, the current one.
 */
export async function signedAgreement(a: { agentId: string; profile: string; job: string; choice: PermissionChoice; source: "app" | "carte"; consigneSha256?: string }): Promise<Envelope> {
  const token = await memberToken();
  await assertHermesRoutines(a.agentId);
  if (a.source === "app" && !a.consigneSha256) throw new ApiError(400, "invalid_request", CONSIGNE_CHANGED);
  const sha = a.consigneSha256 ?? (await consigneSha256(await hermesCron.prompt(a.agentId, a.profile, a.job)));
  return envelopeFrom(await backoffice.routineSendPermission(token, permissionBody({ profile: a.profile, job: a.job, consigneSha256: sha, choice: a.choice, source: a.source })));
}

/** Notes the member's withdrawal with the back office; its signed withdrawal, if it gives one, goes to the instance. */
export async function revokedAgreement(a: { profile: string; job: string }): Promise<Envelope | null> {
  try {
    return envelopeOf(await backoffice.revokeRoutineSendPermission(await memberToken(), { profil: a.profile, job: a.job }));
  } catch (e) {
    // A back office without the route renews nothing either: the instance's withdrawal is enough.
    if (e instanceof BackofficeError && (e.status === 404 || e.status === 405)) return null;
    throw e;
  }
}
