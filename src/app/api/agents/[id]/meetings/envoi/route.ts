import { workspaceBrand } from "@/lib/app-context";
import { ApiError, handleError, noStore, readJson } from "@/lib/http";
import { MAIL_TOOLKITS, senderOptions } from "@/lib/meetings/senders";
import { parseSendRuleChange, ruleSummary, type SendRule } from "@/lib/meetings/send-rule";
import { readSendRule, saveSendRule } from "@/lib/meetings/send-rule-store";
import { meetingScope, type MeetingAccess } from "../_scope";

type Ctx = { params: Promise<{ id: string }> };

// The send rule of Réunions (Leslie, 02/12): who gets every compte rendu, internal and external apart.
async function answer(access: MeetingAccess, rule: SendRule) {
  const [senders, brand] = await Promise.all([senderOptions(access.row, access.expertKey), workspaceBrand(access.row.workspace_id)]);
  return {
    rule,
    company: brand.name,
    summary: ruleSummary(rule, brand.name),
    me: access.user.email,
    expert: senders.expert ? { address: senders.expert.address, canSend: senders.expert.canSend } : null,
    connected: senders.connected.map((c) => ({ id: c.id, label: MAIL_TOOLKITS[c.toolkit], email: c.email })),
  };
}

export async function GET(request: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const access = await meetingScope(id, new URL(request.url).searchParams.get("profile"));
    return noStore(await answer(access, await readSendRule(access.scope)));
  } catch (e) {
    return handleError(e);
  }
}

export async function PUT(request: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const body = await readJson<{ profile?: unknown }>(request);
    const access = await meetingScope(id, body.profile);
    const change = parseSendRuleChange(body);
    if (!change) throw new ApiError(400, "invalid_request", "Choisissez au moins un destinataire.");
    if (change.auto && !change.sender) throw new ApiError(400, "no_sender", "Choisissez la boîte d’envoi.");
    const senders = await senderOptions(access.row, access.expertKey);
    if (change.sender?.kind === "expert" && !senders.expert?.canSend) throw new ApiError(403, "forbidden", "Vous ne pouvez pas envoyer depuis cette boîte e-mail.");
    if (change.sender?.kind === "connected" && !senders.connected.some((c) => c.id === (change.sender as { account: string }).account))
      throw new ApiError(404, "not_found", "Ce compte e-mail n’est plus connecté.");
    return noStore(await answer(access, await saveSendRule(access.scope, change, access.user.email)));
  } catch (e) {
    return handleError(e);
  }
}
