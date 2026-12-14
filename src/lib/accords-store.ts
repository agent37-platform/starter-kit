import "server-only";
import { DRIVE_ROOT } from "@/lib/drive-paths";
import { readVersioned, updateJson, type JsonFile, type MeetingScope } from "@/lib/meetings/drive";
import { ACCORDS_FILE, ACCORDS_MAX_BYTES, addAccord, parseAccords, serializeAccords, type Accord } from "./accords";

// The history lives at the drive's root, hidden (a dot file is never listed as a deliverable), one file per instance.
const FILE: JsonFile<Accord[]> = {
  name: ACCORDS_FILE,
  maxBytes: ACCORDS_MAX_BYTES,
  parse: parseAccords,
  serialize: serializeAccords,
  busy: "L’historique des accords est en cours de mise à jour. Réessayez dans un instant.",
};

export async function readAccords(scope: MeetingScope): Promise<Accord[]> {
  return parseAccords((await readVersioned(scope, DRIVE_ROOT, ACCORDS_FILE, ACCORDS_MAX_BYTES))?.text ?? null);
}

export async function recordAccord(scope: MeetingScope, accord: Accord): Promise<Accord[]> {
  const updated = await updateJson(scope, DRIVE_ROOT, FILE, (current) => addAccord(current, accord));
  return updated?.value ?? [accord];
}
