// Only chat-cards imported: tested on its own.
import { replySegments } from "./chat-cards.ts";

// A salon where I mention one of my Experts works like a conversation with it (the same experience as the
// conversations' chat). The request runs in the Expert's own chat (live steps,
// cards, files), in one conversation per salon and Expert; its final answer is posted in the salon, signed by my
// device and marked with the Expert's key, so every participant reads it from the Expert.

/** On my request in the salon: the app runs it, the instance's salon routine leaves it alone. */
export const RUN_TAG = ["yelema-run", "app"];
/** On an answer relayed by the app: the Expert who wrote it (its key in the directory). */
export const EXPERT_TAG = "expert";
/** Past this, a request left without an answer says so, with « Relancer ». */
export const ANSWER_WAIT_MS = 10 * 60_000;

/** A request handed to an Expert's chat, kept on this device until its answer is in the salon. */
export interface SalonRun {
  salon: string;
  agentId: string;
  profileId: string;
  /** The Expert's key in the salon (its answers are shown from it). */
  key: string;
  /** My message in the salon: the answer replies to it. */
  asked: string;
  askedAt: number;
  prompt: string;
  sent: boolean;
  posted: boolean;
}

const BLOCK = /<yelema-salon\b[^>]*>[\s\S]*?<\/yelema-salon>\s*/g;
/** What I asked, without the salon's context the Expert received with it. */
export const withoutSalonContext = (text: string): string => text.replace(BLOCK, "").trim();

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const hour = (seconds: number) => new Date(seconds * 1000).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Abidjan" });

/**
 * The turn sent to the Expert: the salon's last messages in a tagged block (the chat hides it, the Expert reads it
 * as context, never as the member's words), then the request itself without the @mention.
 */
export function salonPrompt(a: {
  salon: string;
  people: string[];
  recent: { who: string; at: number; text: string }[];
  request: string;
  handles: string[];
}): string {
  let request = a.request;
  for (const h of a.handles) request = request.split(`@${h}`).join("");
  request = request.replace(/[ \t]{2,}/g, " ").trim();
  // What participants wrote (a guest included) is data: no `<` or `>` of theirs may close the block and speak as me.
  const inert = (s: string) => s.replace(/</g, "‹").replace(/>/g, "›");
  const lines = a.recent.slice(-12).map((m) => `${inert(m.who)} (${hour(m.at)}) : ${inert(clip(m.text.replace(/\s+/g, " ").trim(), 400))}`);
  const esc = (s: string) => inert(s).replace(/"/g, "'");
  return [
    `<yelema-salon nom="${esc(a.salon)}">`,
    `Demande reçue dans le salon « ${esc(a.salon)} »${a.people.length ? `, avec ${a.people.map(inert).join(", ")}` : ""}.`,
    ...(lines.length ? ["Derniers messages du salon :", ...lines] : []),
    "Ta réponse finale sera posée telle quelle dans le salon, lue par tous ses participants : le livrable s'y lit, puis son lien.",
    "</yelema-salon>",
    request || "Réponds à la demande du salon ci-dessus.",
  ].join("\n");
}

// A link to a file of the Expert's own drive: the salon's other participants cannot open it, its name stays.
const DRIVE_LINK = /\[([^\]]+)\]\((?:~\/|\/home\/node\/|Livrables\/)[^)]*\)/g;

/** The answer as the salon shows it: its text, a choice card as a numbered list, a connect card as one line. */
export function salonAnswer(content: string): string {
  return replySegments(content)
    .map((s) => {
      if (s.kind === "text") return s.text.replace(DRIVE_LINK, "« $1 »").trim();
      if (s.card.kind === "connect") return `Il me faut l'accès à ${s.card.slug} : connectez-le dans Intégrations.`;
      if (s.card.kind === "evolution") return ""; // a card of the member's own app: nothing for the salon
      return s.card.questions.map((q, i) => `${i + 1}. ${q.question} ${q.options.join(" / ")}`).join("\n");
    })
    .filter(Boolean)
    .join("\n\n")
    .trim();
}

/**
 * Where this request's answer is in its conversation: the turn after the request's own message (the last user message
 * with exactly its text), up to the next user message. Another question asked in that conversation meanwhile (from
 * « Continuer en conversation ») never gives the salon its answer.
 */
export function turnOf<T extends { role: string; content: string }>(messages: T[], prompt: string, clean: (t: string) => string = withoutSalonContext): T[] {
  // `clean`: how the chat shows a member's message once reloaded (blank lines folded…), applied to both sides.
  const asked = clean(prompt);
  const start = messages.findLastIndex((m) => m.role === "user" && clean(m.content) === asked);
  if (start < 0) return [];
  const next = messages.findIndex((m, i) => i > start && m.role === "user");
  return messages.slice(start + 1, next < 0 ? undefined : next);
}

/** The run that may go now for this Expert in this salon: the oldest not posted; the others wait their turn. */
export const activeRuns = (runs: SalonRun[]): SalonRun[] =>
  runs.filter((r) => !r.posted && !runs.some((o) => !o.posted && o.salon === r.salon && o.key === r.key && (o.askedAt < r.askedAt || (o.askedAt === r.askedAt && o.asked < r.asked))));

/** Asked more than ANSWER_WAIT_MS ago (seconds, as the relay dates messages). */
export const waitedTooLong = (askedAt: number, now = Date.now()): boolean => now - askedAt * 1000 > ANSWER_WAIT_MS;

const STORE = "yelema:salon-runs";
type Store = Pick<Storage, "getItem" | "setItem">;
const store = (): Store | null => (typeof localStorage === "undefined" ? null : localStorage);

export function readRuns(s: Store | null = store()): SalonRun[] {
  try {
    const all = JSON.parse(s?.getItem(STORE) ?? "[]");
    return Array.isArray(all) ? (all as SalonRun[]) : [];
  } catch {
    return [];
  }
}

export function writeRuns(runs: SalonRun[], s: Store | null = store()): void {
  try {
    // A run never answered is dropped after a day: it no longer holds the salon.
    const day = Date.now() / 1000 - 86_400;
    s?.setItem(STORE, JSON.stringify(runs.filter((r) => r.askedAt > day)));
  } catch {
    // Private window: the run lasts this visit.
  }
}

/** One conversation per salon and Expert: the request goes on in it, with what was said before. */
const SESSIONS = "yelema:salon-sessions";
export const sessionFor = (salon: string, profileId: string, s: Store | null = store()): string | null => {
  try {
    return (JSON.parse(s?.getItem(SESSIONS) ?? "{}") as Record<string, string>)[`${salon}:${profileId}`] ?? null;
  } catch {
    return null;
  }
};
export function keepSession(salon: string, profileId: string, id: string, s: Store | null = store()): void {
  try {
    const all = JSON.parse(s?.getItem(SESSIONS) ?? "{}") as Record<string, string>;
    s?.setItem(SESSIONS, JSON.stringify({ ...all, [`${salon}:${profileId}`]: id }));
  } catch {
    // Private window: a new conversation next time.
  }
}
