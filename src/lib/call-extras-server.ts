import "server-only";
import { agent37, Agent37Error } from "@/lib/agent37";
import { DRIVE_ROOT } from "@/lib/drive";
import { expertDriveFolders } from "@/lib/expert-folders";
import { CONTENT_TYPES, listEntries, readText, removePath, writeText, type MeetingScope } from "@/lib/meetings/drive";
import { memo } from "@/lib/memo";
import { BOARD_DIR, BOARD_MAX_BYTES, boardOfCall, parseBoard, type Board } from "@/lib/whiteboard";
import { parseExpertScenarios, SCENARIOS_FILE, TRAINING_DIR, TRAINING_FILE, type TrainingFile, type TrainingScenario } from "@/lib/training";

// Ce que l'appel lit et écrit dans le dossier de l'Expert : le tableau blanc qu'il tient (`.tableaux/`) et le
// client qu'il joue pendant un entraînement (`.entrainement/en-cours.json`, relu par le moteur à chaque tour).

// A folder not there yet is never kept: the engine creates it at the first turn of the call, and the board must be
// read from it a poll later, not ten minutes later (Alma at SACRI, 10/12: the board stayed empty).
const roots = memo<{ path: string; found: boolean }>({ ttlMs: 10 * 60_000, ttlOf: (r) => (r.found ? 10 * 60_000 : 0) });

/** `~/Livrables/<Djénéba>` : le dossier où l'Expert écrit vraiment, sinon le premier nom attendu. */
export async function expertRoot(scope: MeetingScope): Promise<string> {
  const root = await roots.get([scope.agentId, scope.userId ?? "", scope.profile].join("\n"), async () => {
    const candidates = await expertDriveFolders(scope.profile);
    if (!candidates.length) throw new Agent37Error(404, "not_found", `No drive folder for ${scope.profile}`);
    const present = new Set(((await listEntries(scope, DRIVE_ROOT)) ?? []).filter((e) => e.type === "directory").map((e) => e.name));
    const found = candidates.find((c) => present.has(c));
    return { path: `${DRIVE_ROOT}/${found ?? candidates[0]}`, found: Boolean(found) };
  });
  return root.path;
}

/** Le tableau tenu pendant cet appel, ou null tant que l'Expert n'en a pas commencé. */
export async function callBoard(scope: MeetingScope, since: number): Promise<Board | null> {
  const folder = `${await expertRoot(scope)}/${BOARD_DIR}`;
  const entry = boardOfCall((await listEntries(scope, folder)) ?? [], since);
  if (!entry) return null;
  const text = await readText(scope, `${folder}/${entry.name}`, BOARD_MAX_BYTES);
  if (!text) return null;
  try {
    return parseBoard(JSON.parse(text), entry.modified);
  } catch {
    return null;
  }
}

async function ensureDir(scope: MeetingScope, path: string): Promise<void> {
  if (await listEntries(scope, path)) return;
  try {
    await agent37.makeDir(scope.agentId, path);
  } catch (e) {
    // Créé entre-temps : c'est ce qu'on voulait.
    if (!(e instanceof Agent37Error && e.status === 409)) throw e;
  }
}

/** Les scénarios que l'Expert a préparés pour ce membre (`.entrainement/scenarios.json`), vides sinon. */
export async function expertScenarios(scope: MeetingScope): Promise<TrainingScenario[]> {
  const text = await readText(scope, `${await expertRoot(scope)}/${TRAINING_DIR}/${SCENARIOS_FILE}`, 64 * 1024).catch(() => null);
  if (!text) return [];
  try {
    return parseExpertScenarios(JSON.parse(text));
  } catch {
    return [];
  }
}

export async function startTraining(scope: MeetingScope, scenario: TrainingFile): Promise<void> {
  const folder = `${await expertRoot(scope)}/${TRAINING_DIR}`;
  await ensureDir(scope, folder);
  await writeText(scope, `${folder}/${TRAINING_FILE}`, JSON.stringify(scenario, null, 2), CONTENT_TYPES.json, { replace: true });
}

export async function endTraining(scope: MeetingScope): Promise<void> {
  await removePath(scope, `${await expertRoot(scope)}/${TRAINING_DIR}/${TRAINING_FILE}`);
}
