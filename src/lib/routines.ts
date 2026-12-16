// An expert's routines: tasks it runs on its own on a schedule, kept by Hermes's own scheduler in the
// expert's profile (lib/hermes-cron reaches it). Shared by the BFF and the Routines tab: no imports.

export interface Routine {
  id: string;
  name: string;
  // What the expert is asked to do, as written (without the skills and file lines below).
  task: string;
  // One line for the list.
  summary: string;
  skills: string[];
  attachment: string | null;
  // Hermes's schedule: a five-field cron expression, or an ISO date-time for a one-off.
  schedule: string;
  enabled: boolean;
  // Shipped with the expert and never turned on: shown under "Proposées par …".
  suggested: boolean;
  // ISO date-times from Hermes; null before the first run, or while paused for the next one.
  lastRunAt: string | null;
  nextRunAt: string | null;
  /** Where Hermes sends the result: « telegram:…,local », « local », « origin », or null. */
  deliver?: string | null;
  /** Hex sha256 of the prompt the member was shown: what an agreement to send signs (Hermes routines only). */
  promptSha256?: string;
}

// The time zone schedules are read in. The instances run on UTC, which is Abidjan's time all year.
export const ROUTINE_TIMEZONE = "Africa/Abidjan";

// The skills and the attached file ride at the end of the prompt, in lines the form can read back.
const SKILLS_HEADER = "Compétences à mobiliser :";
const FILE_PREFIX = "Fichier joint : ";

export function composePrompt(task: string, skills: string[], attachment: string | null): string {
  return [
    task.trim(),
    skills.length ? [SKILLS_HEADER, ...skills.map((s) => `- ${s}`)].join("\n") : "",
    attachment ? `${FILE_PREFIX}${attachment}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function splitPrompt(prompt: string): { task: string; skills: string[]; attachment: string | null } {
  const blocks = prompt.trim().split(/\n{2,}/);
  let attachment: string | null = null;
  let skills: string[] = [];
  if (blocks.length > 1 && blocks[blocks.length - 1].startsWith(FILE_PREFIX)) {
    attachment = blocks.pop()!.slice(FILE_PREFIX.length).trim() || null;
  }
  if (blocks.length > 1 && blocks[blocks.length - 1].startsWith(SKILLS_HEADER)) {
    skills = blocks
      .pop()!
      .split("\n")
      .slice(1)
      .map((line) => line.replace(/^- /, "").trim())
      .filter(Boolean);
  }
  return { task: blocks.join("\n\n"), skills, attachment };
}

// The list's line: the first sentence of the task, without the "Tu es Mamadou." the experts' own
// routines open with (their text is wrapped, so a paragraph's lines are joined first).
export function summarize(task: string): string {
  const text = task.replace(/^Tu es [^.\n]+\.\s*/, "").trim();
  const paragraph = text.split(/\n\s*\n/)[0].replace(/\s*\n\s*/g, " ");
  const line = paragraph.replace(/^[-*\d.\s]+/, "").replace(/\*\*/g, "");
  const sentence = line.match(/^.+?[.!?](\s|$)/)?.[0].trim() ?? line;
  return sentence.length > 160 ? `${sentence.slice(0, 157)}…` : sentence;
}

// What a member reads under « Voir la consigne »: a consigne the Expert or the pack generated (it opens with
// « Tu es X. » or loads a skill) in plain sentences, without « Tu es Djénéba. », the skills it
// loads (`skill_view(…)`, « Charge la compétence … », « Applique … avant d'envoyer »), the file paths and the code
// marks. A consigne a member wrote is shown as written. The Expert still runs the full text; editing a routine
// still shows it whole.
const TECH = /skill_view|SKILL\.md|compétence\b|\bréférence[s]?\/|`|\.md\b|\.py\b|~\/|\/home\//i;
export function readableTask(task: string): string {
  if (!/^\s*Tu es [^.\n]+\./.test(task) && !/skill_view\(/.test(task)) return task.trim();
  const text = task
    .replace(/^Tu es [^.\n]+\.\s*/, "")
    .replace(/skill_view\([^)]*\)/g, "")
    // « (dans `transverse-…` : ) » and other brackets left empty or technical once the call is gone
    .replace(/\s*\([^()]*\)/g, (m) => (TECH.test(m) || !/[a-zà-ÿ]{3}/i.test(m.replace(/dans|:/g, "")) ? "" : m));
  const paragraphs = text.split(/\n\s*\n/).map((p) =>
    p
      .replace(/\s*\n\s*/g, " ")
      .split(/(?<=[.!?])\s+(?=[A-ZÀ-Ý0-9«])/)
      .filter((s) => s.trim() && !TECH.test(s) && !/^(Charge|Applique|Suis le gabarit|Lis la compétence|Ouvre la compétence)\b/i.test(s.trim()))
      .join(" ")
      .replace(/\s{2,}/g, " ")
      .trim()
  );
  const out = paragraphs.filter(Boolean).join("\n\n");
  return out || summarize(task);
}

/** The consigne a member reads for a routine: its task made readable, else its summary. */
export const shownTask = (r: Pick<Routine, "task" | "summary">): string => (r.task ? readableTask(r.task) : r.summary);

// A name from the task when none is given: its first clause, cut at a word.
export function nameFrom(task: string): string {
  const clause = task.trim().split(/[.,;:\n]/)[0].trim();
  if (clause.length <= 50) return clause;
  const cut = clause.slice(0, 50);
  return cut.slice(0, cut.lastIndexOf(" ") > 20 ? cut.lastIndexOf(" ") : 50);
}

// ---- Runs ----

// A routine's run opens with Hermes's own instructions to the expert (cron/scheduler_prompt.py),
// after any skill it loads, before the routine's text.
const RUN_PREAMBLE = "[IMPORTANT: You are running as a scheduled cron job.";

// A run's opening, even cut short in a conversation's preview: the skills it loads as commands
// (« /messages-de-routine ») then Hermes's preamble, whole or cut. A member's own « [IMPORTANT: … » is not one.
const RUN_OPENING = /^(?:\/[\w-]+\s+)*(\[IMPORTANT:[\s\S]*)$/;

export function isRoutineRun(content: string): boolean {
  if (content.includes(RUN_PREAMBLE)) return true;
  const rest = RUN_OPENING.exec(content.trimStart())?.[1].replace(/\s*…$/, "").trimEnd();
  return !!rest && RUN_PREAMBLE.startsWith(rest);
}

/** Where the bracket opened at `from` closes (brackets inside it counted), or -1. */
function closingBracket(text: string, from: number): number {
  let depth = 0;
  for (let i = from; i < text.length; i++) {
    if (text[i] === "[") depth++;
    else if (text[i] === "]" && --depth === 0) return i;
  }
  return -1;
}

// The routine's own instructions, without Hermes's preamble nor the skills loaded before it. After the preamble
// Hermes may add the run's time (« [CURRENT RUN TIME: …] ») and the previous run's output (« ## Your previous run's
// output », in a fenced block), separated by blank lines or by a single space.
/** The fence that closes the first one: a fence line followed by text is an opening, a bare one a closing. */
function closingFence(text: string, fences: RegExpMatchArray[]): number {
  let depth = 0;
  for (let i = 0; i < fences.length; i++) {
    if (fences[i][0].trim() !== "```" || (i > 0 && depth === 0)) depth++;
    else if (--depth === 0) return i;
  }
  return fences.length - 1;
}

export function routineRunText(content: string): string {
  const start = content.indexOf("[IMPORTANT: You are running");
  if (start < 0) return content;
  const end = closingBracket(content, start);
  if (end < 0) return content;
  let rest = content.slice(end + 1).trimStart();
  for (;;) {
    if (rest.startsWith("[CURRENT RUN TIME:")) {
      const e = rest.indexOf("]");
      rest = e < 0 ? "" : rest.slice(e + 1).trimStart();
    } else if (rest.startsWith("## Your previous run")) {
      // The previous output sits between two fence lines; a « ``` » inside it does not close it.
      const fences = [...rest.matchAll(/^```[^\n]*$/gm)];
      const open = fences[0];
      const close = fences.length > 1 ? fences[fences.length > 2 ? closingFence(rest, fences) : 1] : undefined;
      rest = !open || !close ? "" : rest.slice((close.index ?? 0) + close[0].length).trimStart();
    } else break;
  }
  return rest.trim();
}

// What a run was asked, for the member to read: the routine's task in plain words. Commands, paths,
// file names and Hermes's markers stay out (Leslie, 28/10: « évite les trucs genre python »); null
// when nothing plain is left.
const TECHNICAL = /`|\bpython|\.(py|json|sh|md|ya?ml)\b|\/home\/|~\/|\[?\b(SILENT|NO_REPLY|CRON_FAILURE)\b\]?|https?:\/\/|\{|\}/i;
// One sentence: the routine's own line, not the steps it goes through.
const MAX_SENTENCES = 1;

export function routinePlainText(content: string): string | null {
  const { task } = splitPrompt(routineRunText(content));
  const sentences = task
    .replace(/^Tu es [^.\n]+\.\s*/, "")
    .replace(/\*\*/g, "")
    .split(/\n+/)
    .flatMap((line) => line.replace(/^[-*\d.)\s]+/, "").split(/(?<=[.!?])\s+/))
    .map((s) => s.trim())
    // « Tu es Djénéba. » says who answers, not what the routine does.
    .filter((s) => s.length > 2 && !TECHNICAL.test(s) && !/^tu es\b/i.test(s));
  return sentences.length ? sentences.slice(0, MAX_SENTENCES).join(" ") : null;
}

// A run with nothing to report answers [SILENT] (or SILENT / NO_REPLY), alone or on its first or last
// line: Hermes's own rule (gateway/response_filters.py), which then sends nothing.
const SILENT_LINE = /^\[?(SILENT|NO[_ ]REPLY)\]?[.!]?$/i;

// A run that only says it found nothing (Leslie, 09/12: « Après chaque réunion » every 30 minutes, a list of
// conversations « inutile tout ça car y'a rien dedans »): the Expert wrote a sentence instead of [SILENT].
// Short, and every sentence says nothing: « Aucune nouvelle réunion. », « Rien à signaler depuis 17 h. ».
const NOTHING = /^(?:rien|aucune?|pas|personne|néant|tout|toujours)\b/i;
// What the « nothing » is about: never a person or a reply (« Aucune réponse de Konan » is news).
const NOTHING_ABOUT = /(?:à\s+(?:signaler|traiter|remonter|ajouter|faire)|de\s+(?:neuf|nouveau)|déjà\s+traitée?s?|à\s+jour|réunions?|traces?|comptes?\s+rendus?|passage|changement)/i;
const NOTHING_MAX = 220;
// A sentence that goes on after the « nothing » (« Pas de réunion demain, le comité est reporté ») is news.
const GOES_ON = /[,;]|\b(?:sauf|mais|hormis|excepté|à part|cependant|toutefois|en revanche)\b/i;

function saysNothing(text: string): boolean {
  const plain = text.replace(/[*_`>#]/g, "").replace(/[\u{1F300}-\u{1FAFF}\u2600-\u27BF]\uFE0F?/gu, "").trim();
  if (/^ras[.!]?$/i.test(plain)) return true;
  if (!plain || plain.length > NOTHING_MAX || /https?:\/\/|\?|\s:\s/.test(plain)) return false;
  const sentences = plain.split(/(?<=[.!])\s+|\n+/).map((x) => x.replace(/^[-•\d.)\s]+/, "").trim()).filter(Boolean);
  return sentences.length > 0 && sentences.length <= 3 && sentences.every((x) => NOTHING.test(x) && NOTHING_ABOUT.test(x) && !GOES_ON.test(x));
}

export function isSilentRun(answer: string): boolean {
  const text = answer.trim();
  if (!text) return false;
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  return text.toUpperCase().startsWith("[SILENT]") || [text, lines[0], lines[lines.length - 1]].some((l) => SILENT_LINE.test(l));
}

// The marker at the very start or end of a reply: bracketed, or NO_REPLY (never a bare « silent » in a sentence).
const EDGE_MARKER = /^\s*(?:\[(?:SILENT|NO[_ ]REPLY)\]|NO_REPLY\b)[.!]?|(?:\[(?:SILENT|NO[_ ]REPLY)\]|\bNO_REPLY)[.!]?\s*$/gi;

/** The reply without its [SILENT] / NO_REPLY markers: the text and MEDIA lines it carries stay. */
export function withoutSilentMarker(answer: string): string {
  let text = answer.trim();
  for (let prev = ""; prev !== text; ) {
    prev = text;
    const lines = text.split("\n");
    while (lines.length && SILENT_LINE.test(lines[0].trim())) lines.shift();
    while (lines.length && SILENT_LINE.test(lines[lines.length - 1].trim())) lines.pop();
    text = lines.join("\n").replace(EDGE_MARKER, "").trim();
  }
  return text;
}

/** A reply made only of the marker(s): nothing else to read, no file. */
export function isSilentOnly(answer: string): boolean {
  return isSilentRun(answer) && !withoutSilentMarker(answer);
}

export const SILENT_RUN_LABEL = "Rien à signaler : la routine n’a rien envoyé.";

// Hermes names a run's conversation "<routine name> · Oct 16 09:00" and its id "cron_<routine>_<time>".
const RUN_TITLE_DATE = / · [A-Z][a-z]{2} \d{1,2} \d{2}:\d{2}( #\d+)?$/;
// The same title as the member reads it (`runTitle`): « Échéances à 7 jours, 11 déc. 8 h 01 ».
const FR_RUN_DATE = /, \d{1,2} (?:janv|févr|mars|avr|mai|juin|juil|août|sept|oct|nov|déc)\.? \d{1,2} h(?: \d{2})?$/;
const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_FR = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

/** Whether a title is the one Hermes gives a run (« <routine> · Dec 5 09:30 ») or its preamble, not words of its own. */
export function isRunTitle(title: string | null | undefined): boolean {
  const t = (title ?? "").trim();
  return !t || RUN_TITLE_DATE.test(t) || FR_RUN_DATE.test(t) || isRoutineRun(t);
}

// The Expert's first name a pack puts after a routine's name (« Brief du matin (Djénéba) »): never shown, the
// routine is already in that Expert's space. A name in capitals (« (NOVA) ») is the client's own.
const EXPERT_SUFFIX = /\s+\(\p{Lu}\p{Ll}+\)$/u;

/** A run's title in French, without the Expert's name: « Échéances à 7 jours, 11 déc. 8 h 01 ». */
export function runTitle(title: string): string | null {
  const m = / · ([A-Z][a-z]{2}) (\d{1,2}) (\d{2}):(\d{2})( #\d+)?$/.exec(title.trim());
  if (!m) return null;
  const name = title.trim().slice(0, m.index).replace(EXPERT_SUFFIX, "").trim();
  const month = MONTHS_FR[MONTHS_EN.indexOf(m[1])];
  if (!name || !month) return null;
  const minutes = m[4] === "00" ? "" : ` ${m[4]}`;
  return `${name}, ${Number(m[2])} ${month} ${Number(m[3])} h${minutes}`;
}

export interface SessionHint {
  id: string;
  title?: string | null;
  preview?: string | null;
}

// The routine a conversation is a run of, by name, or null for a conversation a person started.
export function routineOfSession({ id, title, preview }: SessionHint): string | null {
  const t = (title ?? "").trim();
  // Hermes may also title a run with its own preamble, the preview then starting with a skill it loaded. A title
  // « <routine> · Dec 11 06:46 » without a preview is a run's (a listing may carry none); with the preview of a
  // person's own words, it is theirs.
  if (!id.startsWith("cron_") && !isRoutineRun(preview ?? "") && !isRoutineRun(t) && !(RUN_TITLE_DATE.test(t) && !preview)) {
    return null;
  }
  return (isRoutineRun(t) || t.startsWith("/") ? "" : t.replace(RUN_TITLE_DATE, "").replace(EXPERT_SUFFIX, "").trim()) || "Routine";
}

// A memory routine works for the expert alone (« Routine de mémoire, silencieuse »): its runs are never
// a conversation nor a notification, whatever they answer (Leslie, 29/10).
const MEMORY_NAME = /^m[ée]moire\b/i;
const MEMORY_TASK = /routine de m[ée]moire/i;

export function isMemoryRun(session: SessionHint): boolean {
  const routine = routineOfSession(session);
  if (routine === null) return false;
  return MEMORY_NAME.test(routine) || MEMORY_TASK.test(session.preview ?? "") || MEMORY_TASK.test(session.title ?? "");
}

export function isMemoryRoutine(r: Pick<Routine, "name" | "task">): boolean {
  return MEMORY_NAME.test(r.name.trim()) || MEMORY_TASK.test(r.task);
}

// Whether a past run opens as a conversation: only one that delivered something, and never a memory
// routine's (Leslie, 30/10: « rien à signaler » is a line in the history, not a page).
export function runOpens(run: Pick<RoutineRun, "outcome">, routine: Pick<Routine, "name" | "task">): boolean {
  return run.outcome === "sent" && !isMemoryRoutine(routine);
}

// Whether a conversation is one of THIS routine's runs: its id, else its title (name cut as Hermes does).
export function isRunOf(session: SessionHint, routine: { id: string; hermesName: string }): boolean {
  if (session.id.startsWith(`cron_${routine.id}_`)) return true;
  const base = routine.hermesName.split(/\s+/).join(" ").slice(0, 60).trim();
  return !!base && routineOfSession(session) !== null && (session.title ?? "").startsWith(`${base} · `);
}

export type RunOutcome = "sent" | "silent" | "failed";

export interface RoutineRun {
  sessionId: string;
  /** Epoch milliseconds. */
  at: number;
  /** null when the conversation could not be read. */
  outcome: RunOutcome | null;
}

// What a run came to, from its last answer: none or [CRON_FAILURE] is a failure.
export function runOutcome(lastAnswer: string | null): RunOutcome {
  if (!lastAnswer?.trim() || lastAnswer.trim().startsWith("[CRON_FAILURE]")) return "failed";
  // « Nothing to say » only counts a pass as silent; the message itself is always shown.
  return isSilentRun(lastAnswer) || saysNothing(lastAnswer.trim()) ? "silent" : "sent";
}

// ---- Schedules ----

const DAYS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];

const pad = (n: string | number) => String(n).padStart(2, "0");

export function isOneOff(schedule: string): boolean {
  return schedule.includes("T");
}

export interface Recurrence {
  label: string;
  dom: string; // day of the month
  dow: string; // day of the week
}

// The choices of the form's "Récurrent" list.
export const RECURRENCES: Recurrence[] = [
  { label: "Chaque jour", dom: "*", dow: "*" },
  { label: "Du lundi au vendredi", dom: "*", dow: "1-5" },
  ...[1, 2, 3, 4, 5, 6, 0].map((d) => ({ label: `Chaque ${DAYS[d]}`, dom: "*", dow: String(d) })),
  { label: "Le 1er du mois", dom: "1", dow: "*" },
];

// Days part of a cron expression in words ("Chaque lundi et jeudi"), or null when it has none.
function recurrenceLabel(dom: string, dow: string): string | null {
  const preset = RECURRENCES.find((r) => r.dom === dom && r.dow === dow);
  if (preset) return preset.label;
  if (dom === "*" && dow === "1-6") return "Du lundi au samedi";
  if (dom === "*" && /^[0-7](,[0-7])+$/.test(dow)) {
    const names = dow.split(",").map((d) => DAYS[Number(d) % 7]);
    return `Chaque ${names.slice(0, -1).join(", ")} et ${names[names.length - 1]}`;
  }
  if (/^\d{1,2}$/.test(dom) && dow === "*") return `Le ${dom} du mois`;
  return null;
}

export interface CronParts {
  dom: string;
  dow: string;
  time: string; // "09:30"
}

// The parts the form edits, or null for an expression it can't show (steps, months, ranges of hours).
export function cronParts(schedule: string): CronParts | null {
  const f = schedule.trim().split(/\s+/);
  if (f.length !== 5 || !/^\d{1,2}$/.test(f[0]) || !/^\d{1,2}$/.test(f[1]) || f[3] !== "*") return null;
  if (!recurrenceLabel(f[2], f[4])) return null;
  return { dom: f[2], dow: f[4], time: `${pad(f[1])}:${pad(f[0])}` };
}

export function cronFor({ dom, dow, time }: CronParts): string {
  const [h, m] = time.split(":").map(Number);
  return `${m} ${h} ${dom} * ${dow}`;
}

// "2026-10-06" + "09:00" → the one-off's ISO date-time, in the routines' time zone (UTC).
export function oneOffFor(date: string, time: string): string {
  return `${date}T${time}:00+00:00`;
}

export function recurrenceOf(parts: CronParts): string {
  return recurrenceLabel(parts.dom, parts.dow) ?? "";
}

// "07:30" → "7 h 30", "17:00" → "17 h": as a French reader says it (Leslie, 30/10), with no-break
// spaces so a narrow row never splits « 7 h » from « 30 ».
export function frTime(time: string): string {
  const [h, m] = time.split(":").map(Number);
  return m ? `${h}\u00a0h\u00a0${pad(String(m))}` : `${h}\u00a0h`;
}

// « 17 7-21 * * * », the memory routines' hourly runs, read « Toutes les heures de 7 h à 21 h »
// rather than « Horaire : 17 7-21 * * * ».
function hourlyLabel(f: string[]): string | null {
  if (f[2] !== "*" || f[3] !== "*" || !["*", "1-5"].includes(f[4])) return null;
  const days = f[4] === "1-5" ? ", du lundi au vendredi" : "";
  // « */30 * * * * » : toutes les 30 minutes (veille de la boîte e-mail), jamais l'expression brute.
  const every = /^\*\/(\d{1,2})$/.exec(f[0]);
  if (every) {
    const span = /^(\d{1,2})-(\d{1,2})$/.exec(f[1]);
    const min = Number(every[1]);
    // cron restarts the count each hour: « */45 » runs at :00 and :45, not every 45 minutes.
    if (min < 1 || 60 % min !== 0) return null;
    const head = min === 1 ? "Chaque minute" : `Toutes les ${min} minutes`;
    if (f[1] === "*") return `${head}${days}`;
    if (span) return `${head} de ${frTime(span[1])} à ${frTime(span[2])}${days}`;
    return null;
  }
  if (!/^\d{1,2}$/.test(f[0])) return null;
  const range = /^(\d{1,2})-(\d{1,2})$/.exec(f[1]);
  if (range) return `Toutes les heures de ${frTime(range[1])} à ${frTime(range[2])}${days}`;
  const step = /^\*\/(\d{1,2})$/.exec(f[1]);
  if (step) return `Toutes les ${step[1]} heures${days}`;
  if (f[1] === "*") return `Toutes les heures${days}`;
  return null;
}

const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const andList = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} et ${xs[xs.length - 1]}` : xs[0]);
const dayNum = (d: string) => (Number(d) === 1 ? "1er" : String(Number(d)));

// Any other expression with a fixed hour, read in words rather than shown raw (Leslie, 06/11:
// « Horaire : 45 8 2 1,4,7,10 * »): days of the month and months as lists, days of the week as a
// list or a range. « Le 2 janvier, avril, juillet et octobre à 8 h 45 ». Null when it is not one.
function fixedTimeLabel(f: string[]): string | null {
  if (!/^\d{1,2}$/.test(f[0]) || !/^\d{1,2}$/.test(f[1])) return null;
  const [, , dom, mon, dow] = f;
  const list = /^\d{1,2}(,\d{1,2})*$/;
  const span = /^(\d{1,2})-(\d{1,2})$/.exec(dom);
  if (span && mon === "*" && dow === "*") {
    if (Number(span[1]) < 1 || Number(span[1]) >= Number(span[2]) || Number(span[2]) > 31) return null;
    return `${dom === "28-31" ? "En fin de mois" : `Du ${dayNum(span[1])} au ${dayNum(span[2])} du mois`} à ${frTime(`${f[1]}:${f[0]}`)}`;
  }
  if ((dom !== "*" && !list.test(dom)) || (mon !== "*" && !list.test(mon))) return null;
  const months = mon === "*" ? null : mon.split(",").map((m) => MONTHS[Number(m) - 1]);
  if (months?.some((m) => !m)) return null;
  let days: string | null = null;
  if (dow !== "*") {
    const range = /^([0-7])-([0-7])$/.exec(dow);
    if (range) days = `du ${DAYS[Number(range[1]) % 7]} au ${DAYS[Number(range[2]) % 7]}`;
    else if (/^[0-7](,[0-7])*$/.test(dow)) days = `le ${andList(dow.split(",").map((d) => DAYS[Number(d) % 7]))}`;
    else return null;
  }
  const at = `à ${frTime(`${f[1]}:${f[0]}`)}`;
  if (dom !== "*") {
    const dates = dom.split(",").map(dayNum);
    const head = dates.length > 1 ? `Les ${andList(dates)}` : `Le ${dates[0]}`;
    return `${head} ${months ? andList(months) : "du mois"}${days ? `, ${days}` : ""} ${at}`;
  }
  if (months) return `${days ? `Chaque semaine ${days}` : "Chaque jour"} en ${andList(months)} ${at}`;
  return days ? `Chaque semaine ${days} ${at}` : null;
}

// Several hours a day: « */5 16 * * 1-5 », « */10 7-8,16-23 * * 1-5 », « 0 8,10,12 * * 1-5 ». Null when it is not one.
function severalHoursLabel(f: string[]): string | null {
  const [min, hours, dom, mon, dow] = f;
  if (dom !== "*" || mon !== "*") return null;
  let days = "";
  const range = /^([0-7])-([0-7])$/.exec(dow);
  if (range) days = `, du ${DAYS[Number(range[1]) % 7]} au ${DAYS[Number(range[2]) % 7]}`;
  else if (/^[0-7](,[0-7])*$/.test(dow)) days = `, le ${andList(dow.split(",").map((d) => DAYS[Number(d) % 7]))}`;
  else if (dow !== "*") return null;
  const spans = hours.split(",").map((h) => /^(\d{1,2})(?:-(\d{1,2}))?$/.exec(h));
  if (spans.some((s) => !s)) return null;
  const every = /^\*\/(\d{1,2})$/.exec(min);
  if (every) {
    const n = Number(every[1]);
    if (n < 2 || 60 % n !== 0) return null;
    return `Toutes les ${n} minutes, ${andList(spans.map((s) => `de ${frTime(s![1])} à ${frTime(s![2] ?? String(Number(s![1]) + 1))}`))}${days}`;
  }
  if (!/^\d{1,2}$/.test(min) || spans.some((s) => s![2])) return null;
  return `À ${andList(spans.map((s) => frTime(`${s![1]}:${min}`)))}${days || ", chaque jour"}`;
}

// The engine's interval routines (« every 30m », « 30m », « every 2h », « 1d »), as an Expert creates them:
// « Toutes les 30 minutes », never « Horaire : every 30m ».
function intervalLabel(schedule: string): string | null {
  const m = /^(?:every\s+)?(\d{1,4})\s*(m|min|minutes?|h|hours?|d|days?)$/i.exec(schedule.trim());
  if (!m) return null;
  const n = Number(m[1]);
  if (!n) return null;
  const unit = m[2][0].toLowerCase();
  if (unit === "m") return n === 1 ? "Chaque minute" : n % 60 === 0 ? (n === 60 ? "Toutes les heures" : `Toutes les ${n / 60} heures`) : `Toutes les ${n} minutes`;
  if (unit === "h") return n === 1 ? "Toutes les heures" : n % 24 === 0 ? (n === 24 ? "Tous les jours" : `Tous les ${n / 24} jours`) : `Toutes les ${n} heures`;
  return n === 1 ? "Tous les jours" : `Tous les ${n} jours`;
}

// "Chaque lundi à 7 h 30", "Le 6 octobre à 9 h, une fois".
export function scheduleLabel(schedule: string): string {
  if (isOneOff(schedule)) {
    const d = new Date(schedule);
    if (Number.isNaN(d.getTime())) return schedule;
    const day = d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "UTC" });
    return `Le ${day} à ${frTime(`${d.getUTCHours()}:${d.getUTCMinutes()}`)}, une fois`;
  }
  const parts = cronParts(schedule);
  if (parts) return `${recurrenceOf(parts)} à ${frTime(parts.time)}`;
  const iv = intervalLabel(schedule);
  if (iv) return iv;
  const f = schedule.trim().split(/\s+/);
  return (f.length === 5 && (hourlyLabel(f) ?? fixedTimeLabel(f) ?? severalHoursLabel(f))) || `Horaire : ${schedule}`;
}

/** The frequency as the form shows it: a schedule it cannot say in words is never shown raw. */
export function frequencyLabel(schedule: string): string {
  const label = scheduleLabel(schedule);
  return label.startsWith("Horaire : ") || label === schedule ? "Horaire particulier" : label;
}

/** « mercredi 16 décembre à 17 h », with the year when it is not this one. */
export function fullRunDate(at: number, now = Date.now()): string {
  const d = new Date(at);
  const year = d.getUTCFullYear() !== new Date(now).getUTCFullYear();
  const day = d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", ...(year ? { year: "numeric" } : {}), timeZone: "UTC" });
  return `${day} à ${frTime(`${d.getUTCHours()}:${d.getUTCMinutes()}`)}`;
}

// A run's day and hour, in words and in the routines' time zone (UTC): « aujourd’hui à 17 h »,
// « demain à 7 h 30 », « hier à 8 h », « lundi à 7 h 30 », « le 12 novembre à 9 h ».
export function runDayLabel(at: number, now = Date.now()): string {
  const d = new Date(at);
  const n = new Date(now);
  const time = frTime(`${d.getUTCHours()}:${d.getUTCMinutes()}`);
  const days = Math.round((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate())) / 86_400_000);
  if (days === 0) return `aujourd’hui à ${time}`;
  if (days === 1) return `demain à ${time}`;
  if (days === -1) return `hier à ${time}`;
  if (Math.abs(days) < 7) return `${d.toLocaleDateString("fr-FR", { weekday: "long", timeZone: "UTC" })}${days < 0 ? " dernier" : ""} à ${time}`;
  return `le ${d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "UTC" })} à ${time}`;
}
export const nextRunLabel = runDayLabel;

/**
 * The chip beside a routine's schedule. A next run already past (an instance that slept: no routine
 * runs then) never reads « Prochaine : lundi dernier » (Leslie, 01/11): it says the run has not left yet.
 */
export function nextRunChip(nextRunAt: number, now = Date.now()): string {
  if (nextRunAt < now - 60_000) return `Pas encore partie, prévue ${runDayLabel(nextRunAt, now)}`;
  return `Prochaine : ${runDayLabel(nextRunAt, now)}`;
}

const PLATFORMS: Record<string, string> = { telegram: "Telegram", slack: "Slack", teams: "Teams", whatsapp: "WhatsApp", discord: "Discord", email: "e-mail", local: "l’app", app: "l’app" };

// Where a routine's result arrives (PDF du 30/10 : « canal de réception »). The app always shows a run
// that delivered; « origin » or nothing is a routine an Expert set up from a chat: its result is in the
// app only. Said calmly, with a way to receive it elsewhere too, never as an alert (Leslie, 01/11).
export function deliveryLabel(deliver: string | null | undefined): { text: string; ok: boolean } {
  const targets = (deliver ?? "").split(",").map((t) => t.trim().split(":")[0].toLowerCase()).filter(Boolean);
  if (!targets.length || targets.every((t) => t === "origin")) return { text: "Reçue dans l’app", ok: false };
  const names = [...new Set(["l’app", ...targets.filter((t) => t !== "origin").map((t) => PLATFORMS[t] ?? t)])];
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} et ${names[names.length - 1]}` : names[0];
  return { text: `Reçue dans ${list}`, ok: true };
}

/** « The app only », ticked off every channel in the routine's sheet. Hermes knows no platform « app » and sends
 *  nowhere. A « local » is older: the Expert had no channel then, so it follows the channels like « origin ». */
export const APP_ONLY = "app";

/** Where a routine may deliver, each target with its name (« telegram:123:45 » → Telegram), and whether it is on. The
 *  app is always on: every run shows there. */
export function deliveryChoices(current: string | null | undefined, available: string): { target: string; label: string; on: boolean }[] {
  const targets = (s: string | null | undefined) => (s ?? "").split(",").map((t) => t.trim()).filter((t) => t && t !== "origin" && t !== "local" && t !== APP_ONLY);
  const on = new Set(targets(keptDelivery(current, available)));
  return targets(available).map((t) => ({ target: t, label: PLATFORMS[t.split(":")[0].toLowerCase()] ?? t, on: on.has(t) }));
}

/** The deliver to keep when a routine is saved or switched on: the member's choice while every target of it still
 *  exists (a channel unticked stays off; `APP_ONLY` stays), else every channel of the Expert as they are today
 *  (`freshDelivery`): a former « local » too. */
export function keptDelivery(current: string | null | undefined, available: string): string {
  const have = new Set(available.split(",").map((t) => t.trim()).filter((t) => t !== "local").concat(APP_ONLY));
  const mine = (current ?? "").split(",").map((t) => t.trim()).filter(Boolean);
  return mine.length && !mine.includes("origin") && mine.every((t) => have.has(t)) ? mine.join(",") : freshDelivery(available);
}

/** A routine nobody chose channels for: every channel of the Expert today, else « origin », which the app points at
 *  the channels once one is connected (`repointRoutines`). */
export const freshDelivery = (available: string): string => (available.trim() && available !== "local" ? available : "origin");

/** The deliver for the channels ticked, among those that exist; none ticked: `APP_ONLY`. */
export function deliveryOf(available: string, ticked: readonly string[]): string {
  const keep = available.split(",").map((t) => t.trim()).filter((t) => t && t !== "local" && ticked.includes(t));
  return keep.length ? keep.join(",") : APP_ONLY;
}

// Today, or a day ahead, as "YYYY-MM-DD" (the form's date field).
export function todayIso(offsetDays = 0): string {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  return d.toISOString().slice(0, 10);
}

// Upkeep: the routines an expert runs on itself (memory, the morning prep, the evening tidy-up, its connections, its
// own review) or that only sync a form to a sheet. They send nothing when all is well and open no
// conversation, so the Routines tab folds them under « Entretien », below the work (Leslie, 29/10).
const UPKEEP = [
  /^routine de mémoire\b/i,
  /\bprépare ta journée en silence\b/i,
  /\brange ta journée sans écrire\b/i,
  /\brévise ta mémoire\b/i,
  /\bbalaie tes connexions\b/i,
  /^synchronise\b/i,
];
// « Ce que j'ai repéré » : active dès l'installation, donc rangée dans Entretien.
const UPKEEP_NAME = /^(m[ée]moire\b|r[ée]vision (de la )?m[ée]moire|relecture de moi|pr[ée]paration du matin|rangement du soir|balayage des connexions|ce que j['’]ai rep[ée]r[ée])|\bsynchro\b/i;

export function isUpkeep(r: Pick<Routine, "name" | "task">): boolean {
  if (UPKEEP_NAME.test(r.name.trim())) return true;
  const task = r.task.replace(/^Tu es [^.\n]+\.\s*/, "").trim();
  return UPKEEP.some((re) => re.test(task));
}

/**
 * One row per routine: its latest run. Earlier runs stay in Updates, « Non lues » and the routine's history; a
 * background task keeps its own rows. Runs are grouped by the routine id in `cron_<routine>_…`, by name otherwise:
 * two routines shown under the same name stay two rows.
 */
export function latestRunPerRoutine<T extends { routine?: string | null; background?: boolean; last_active: number; session_id?: string }>(rows: readonly T[]): T[] {
  const key = (r: T) => /^cron_([^_]+)_/.exec(r.session_id ?? "")?.[1] ?? `nom:${r.routine}`;
  const newest = new Map<string, T>();
  for (const r of rows) {
    if (!r.routine || r.background) continue;
    const seen = newest.get(key(r));
    if (!seen || r.last_active > seen.last_active) newest.set(key(r), r);
  }
  return rows.filter((r) => !r.routine || r.background || newest.get(key(r)) === r);
}
