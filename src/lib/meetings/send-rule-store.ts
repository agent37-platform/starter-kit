import "server-only";
import { meetingsRoot, readVersioned, updateJson, type JsonFile, type MeetingScope } from "./drive";
import { SEND_RULE_FILE, SEND_RULE_MAX_BYTES, parseSendRule, serializeSendRule, type SendRule, type SendRuleChange } from "./send-rule";

const SEND_RULE_JSON: JsonFile<SendRule> = {
  name: SEND_RULE_FILE,
  maxBytes: SEND_RULE_MAX_BYTES,
  parse: parseSendRule,
  serialize: serializeSendRule,
  busy: "Le réglage d’envoi est en cours de mise à jour. Réessayez dans un instant.",
};

export async function readSendRule(scope: MeetingScope): Promise<SendRule> {
  const root = await meetingsRoot(scope);
  return parseSendRule((await readVersioned(scope, root, SEND_RULE_FILE, SEND_RULE_MAX_BYTES))?.text ?? null);
}

export async function saveSendRule(scope: MeetingScope, change: SendRuleChange, by: string | null): Promise<SendRule> {
  const root = await meetingsRoot(scope);
  const updated = await updateJson(scope, root, SEND_RULE_JSON, (current) => ({ ...current, ...change, updatedAt: new Date().toISOString(), updatedBy: by }));
  return updated?.value ?? parseSendRule(null);
}
