import { agent37, Agent37Error } from "@/lib/agent37";
import { requireAgentAccess } from "@/lib/auth";
import { BackofficeError } from "@/lib/backoffice";
import { ApiError, handleError, json, readJson } from "@/lib/http";
import { answerReply, isFingerprint, isSendChoice, isSendId } from "@/lib/pending-sends";
import { DEFAULT_PROFILE, resolveProfile } from "@/lib/profiles";
import { signedAgreement, signedApproval } from "@/lib/routine-permission";
import { checkChoice, DEFAULT_CAP, isJobId, isSha256, type Envelope } from "@/lib/routine-sends";

type Ctx = { params: Promise<{ id: string; sendId: string }> };

// The member's late answer to a parked send: the instance runs it once, as shown (fingerprint), or drops it.
// Asked once: a cut or a failure answers 502 and the browser reads the list again instead of posting twice.
// `once` and `always` are signed by the back office first: the expert cannot approve its own send; `deny` is not.
// `always` (a send parked by a routine): the recipients the card showed join that routine's signed agreement first.
export async function POST(request: Request, { params }: Ctx) {
  try {
    const { id, sendId } = await params;
    const { row } = await requireAgentAccess(id);
    const body = await readJson<{ choice?: unknown; fingerprint?: unknown; profile?: unknown; routine?: unknown; consigneSha256?: unknown; recipients?: unknown; channel?: unknown }>(request);
    const profile = await resolveProfile(row, body.profile, "known");
    const choice = body.choice;
    if (!isSendId(sendId) || !isSendChoice(choice)) return json({ status: "error" }, 400);
    const fingerprint = choice === "deny" ? undefined : body.fingerprint;
    if (choice !== "deny" && !isFingerprint(fingerprint)) return json({ status: "error" }, 400);
    let envelope: Envelope | undefined;
    if (choice === "once") {
      try {
        envelope = await signedApproval({ profile, sendId, fingerprint: fingerprint as string });
      } catch (e) {
        if (!(e instanceof ApiError || e instanceof BackofficeError)) throw e;
        return json({ status: "unsigned", message: e.message }, 409);
      }
    }
    if (choice === "always") {
      // Nothing is sent when the agreement cannot be signed: the card says why, and « once » stays possible.
      const agreed = checkChoice({ portee: "destinataires", canaux: [body.channel], destinataires: body.recipients, plafondJour: DEFAULT_CAP });
      if (!isJobId(body.routine) || "error" in agreed) return json({ status: "unsigned", message: "error" in agreed ? agreed.error : "Cet envoi ne vient pas d’une routine." }, 409);
      try {
        envelope = await signedAgreement({ agentId: id, profile, job: body.routine, choice: agreed, source: "carte", ...(isSha256(body.consigneSha256) ? { consigneSha256: body.consigneSha256 } : {}) });
      } catch (e) {
        if (!(e instanceof ApiError || e instanceof BackofficeError)) throw e;
        return json({ status: "unsigned", message: e.message }, 409);
      }
    }

    const upstream = await agent37
      .answerPendingSend(id, sendId, { choice, ...(isFingerprint(fingerprint) ? { fingerprint } : {}), ...(profile !== DEFAULT_PROFILE ? { profile } : {}), ...(envelope ? { envelope } : {}) })
      .catch((e: unknown) => {
        if (e instanceof Agent37Error) throw e;
        console.error("[chat/pending-approvals] answer", e instanceof Error ? e.message : e);
        return null;
      });
    if (!upstream) return json({ status: "error" }, 502);
    const reply = answerReply(upstream.status, await upstream.json().catch(() => null));
    if (reply.http === 502) console.error(`[chat/pending-approvals] upstream ${upstream.status}`);
    return json(reply.body, reply.http);
  } catch (e) {
    return handleError(e);
  }
}

// The call lasts as long as the send itself.
export const maxDuration = 120;
