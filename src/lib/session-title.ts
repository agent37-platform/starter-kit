import { isOpeningMessage } from "./coffret.ts";
import { COMMAND_DEFS } from "./expert-commands.data.ts";
import { isRoutineRun, runTitle } from "./routines.ts";

// A conversation's name in the list, in French. Hermes names a conversation opened by a command in
// English (« Run tableau command #4 »): the member reads what it was for (Leslie, 29/10).
const COMMANDS: Record<string, string> = {
  tableau: "Tableau de bord",
  // The three commands the empty conversation runs behind plain words (Leslie, 31/10).
  onboarding: "Bien démarrer",
  memoire: "Sa mémoire",
  configuration: "Ses outils",
};

// « Run tableau command #4 », and since 03/11 « /tableau #3 » (Leslie's screenshot).
const COMMAND_TITLE = /^(?:Run \/?([\w-]+) command|\/([\w-]+))(?: #\d+)?$/i;
const COMMAND_PREVIEW = /^\/([\w-]+)\s*$/;

// La conversation qu'ouvre un coffret de Noël : son premier message est technique, jamais montré.
const OPENING_TITLE = "Bienvenue";

export function sessionTitle(title: string | null | undefined, preview: string | null | undefined): string | null {
  const opening = (v: string) => isOpeningMessage({ role: "user", content: v });
  const t = title?.trim() || "";
  const p = preview?.trim() || "";
  if (opening(t) || (!t && opening(p))) return OPENING_TITLE;
  // A routine's run: its name and when, in French (« Échéances à 7 jours, 11 déc. 8 h 01 »); a run titled after
  // Hermes's own preamble or the skill it loads (« /messages-de-routine ») has no words of its own.
  const run = runTitle(t);
  if (run) return run;
  if (isRoutineRun(t) || isRoutineRun(p)) return null;
  const named = COMMAND_TITLE.exec(t);
  // Opened by a bare command and named by Hermes after it, in English (« Onboarding setup », « Memoire command help »,
  // Leslie 07/12 : « évitons l'anglais ») : the command's French name. A title without the command's word (a rename) stays.
  const sent = COMMAND_PREVIEW.exec(p)?.[1];
  const generic = GENERIC_TITLE.test(t);
  const auto = sent && (!t || generic || t.toLowerCase().includes(sent.toLowerCase())) ? sent : undefined;
  const command = (named?.[1] ?? named?.[2]) ?? auto;
  // Never « Commande x » : the button's words, else what follows the command, else nothing.
  if (command) return COMMANDS[command.toLowerCase()] ?? commandLabel(command) ?? (subjectOf(p.replace(/^\/[\w-]+\s*/, "")) || null);
  // A title that says nothing (« Bot Chat », « New chat », Leslie 10/12 : « une idée du contenu ») : its first words.
  if (generic) return subjectOf(p.replace(/^\/[\w-]+\s*/, "")) || null;
  return t || p || null;
}

/** A command's label in the member's words (« Préparer un devis »), whichever Expert has it. */
function commandLabel(command: string): string | null {
  const c = command.toLowerCase();
  const def = COMMAND_DEFS[c] ?? Object.entries(COMMAND_DEFS).find(([k]) => k.endsWith(`:${c}`))?.[1];
  return def?.label ?? null;
}

// What Hermes or a channel names a conversation when it has nothing to say: the channel and « Chat », « New chat ».
const GENERIC_TITLE = /^(?:(?:bot|web|api|cron|telegram|whatsapp|slack|teams|email|new|untitled|nouvelle?)\s+)?(?:chat|conversation|session|discussion)(?:\s+#?\d+)?$|^untitled$/i;
const SUBJECT_MAX = 60;
// A period that ends no clause: an initial or an abbreviation (« M. Konan », « Dr. Koné »).
const ABBR = /(?:^|\s)(?:\p{L}|Mmes?|Mlle|MM|Dr|Pr|Me|Mgr|Ste?|etc|cf|réf|tél|n°)$/iu;

/** A message's subject: its first clause (before « : », « . » or a line break), cut at a word. */
export function subjectOf(text: string): string {
  const plain = text.replace(/[*_#>`]/g, "").trim();
  const end = [...plain.matchAll(/\s+:\s|[.!?](?=\s|$)|\n/g)].find((m) => m[0] !== "." || !ABBR.test(plain.slice(0, m.index)));
  const first = plain.slice(0, end?.index).trim();
  if (first.length <= SUBJECT_MAX) return first;
  const cut = first.slice(0, SUBJECT_MAX);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), 30)).trim()}…`;
}

/**
 * A message that is a bare command the app sent for the member (« /onboarding »), in the words of its
 * button; any other text as is. The member never reads a command (Leslie, 31/10).
 */
export function commandText(content: string, pronoun: "il" | "elle" | null = null): string {
  const name = COMMAND_PREVIEW.exec(content.trim())?.[1]?.toLowerCase();
  if (!name || !(name in COMMANDS)) return content;
  if (name === "memoire") return pronoun === "il" ? "Ce qu’il sait" : pronoun === "elle" ? "Ce qu’elle sait" : "Sa mémoire";
  return COMMANDS[name];
}
