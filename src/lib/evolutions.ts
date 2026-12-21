// « Soumettre un besoin » (installation SACRI, 02/12) : a member tells an Expert (Koffi) what the company's own
// app is missing ; the Expert makes the mock-up and the code, and the company's developer validates before it goes
// live, without a meeting. The validation is given in the chat, on the Expert's card (Leslie, 03/12: « toutes les
// validations se font dans le chat »); the Expert then hands the code to the developer. One file per request in the shared drive is the state that the chat card, the bell and
// the Expert all read:
//
//   ~/Livrables/Evolutions/<id>/evolution.json
//
// The Expert lays the card in its reply as a fenced block holding the id (lib/chat-cards.ts):
//
//   ```yelema-evolution
//   commandes-filtres
//   ```
//
// No imports: tested on its own.

export const EVOLUTIONS_ROOT = "~/Livrables/Evolutions";
export const EVOLUTION_FILE = "evolution.json";
export const EVOLUTION_MAX_BYTES = 64 * 1024;

const ID = /^[a-z0-9][a-z0-9-]{1,60}$/;
const MAX_TEXT = 400;
const MAX_LINES = 6;

/** a-valider : chez le développeur ; validee : il a dit oui, la mise en ligne se fait ; en-ligne : c'est fait. */
export type EvolutionState = "a-valider" | "validee" | "a-modifier" | "refusee" | "en-ligne";
const STATES: EvolutionState[] = ["a-valider", "validee", "a-modifier", "refusee", "en-ligne"];

export interface Evolution {
  id: string;
  title: string;
  /** The Expert's profile that made it (Koffi), so the decision goes back to it. */
  expert: string | null;
  /** The conversation where it was asked: the decision lands there. */
  session: string | null;
  askedBy: string | null;
  askedAt: string | null;
  changes: string[];
  /** Drive paths of the screen today and the screen proposed (images), the mock-up and the code. */
  before: string | null;
  after: string | null;
  mockup: string | null;
  code: string | null;
  codeSummary: string | null;
  developer: { name: string; email: string | null } | null;
  state: EvolutionState;
  decidedBy: string | null;
  decidedAt: string | null;
  note: string | null;
  /** Where the change can be seen once live. */
  link: string | null;
}

export const isEvolutionId = (id: string): boolean => ID.test(id);
export const evolutionPath = (id: string): string => `${EVOLUTIONS_ROOT}/${id}/${EVOLUTION_FILE}`;

const text = (v: unknown, max = MAX_TEXT): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
// Only a file inside the drive, never a path that climbs out of it.
const drivePath = (v: unknown): string | null => {
  const s = text(v, 300);
  return s && (s.startsWith("~/") || s.startsWith("/home/")) && !s.split("/").includes("..") ? s : null;
};
const httpsLink = (v: unknown): string | null => {
  const s = text(v, 300);
  return s && /^https:\/\/[^\s]+$/.test(s) ? s : null;
};

/** The file as the Expert or a decision wrote it (French keys, the Expert's language), or null if unusable. */
export function parseEvolution(raw: string | null | undefined, fallbackId?: string): Evolution | null {
  if (!raw) return null;
  let o: Record<string, unknown>;
  try {
    const v = JSON.parse(raw);
    if (!v || typeof v !== "object" || Array.isArray(v)) return null;
    o = v as Record<string, unknown>;
  } catch {
    return null;
  }
  const id = text(o.id, 61) ?? fallbackId ?? null;
  const title = text(o.titre, 160);
  if (!id || !isEvolutionId(id) || !title) return null;
  const dev = o.developpeur && typeof o.developpeur === "object" ? (o.developpeur as Record<string, unknown>) : null;
  const devName = dev ? text(dev.nom, 80) : null;
  const devEmail = dev ? text(dev.email, 160)?.toLowerCase() ?? null : null;
  const state = STATES.includes(o.etat as EvolutionState) ? (o.etat as EvolutionState) : "a-valider";
  return {
    id,
    title,
    expert: text(o.expert, 80),
    session: text(o.session, 120),
    askedBy: text(o.demande_par, 120),
    askedAt: text(o.demande_le, 40),
    changes: Array.isArray(o.changements) ? o.changements.map((c) => text(c, 200)).filter((c): c is string => c !== null).slice(0, MAX_LINES) : [],
    before: drivePath(o.avant),
    after: drivePath(o.apres),
    mockup: drivePath(o.maquette),
    code: drivePath(o.code),
    codeSummary: text(o.code_resume, 120),
    developer: devName ? { name: devName, email: devEmail } : null,
    state,
    decidedBy: text(o.decide_par, 120),
    decidedAt: text(o.decide_le, 40),
    note: text(o.note, 600),
    link: httpsLink(o.lien),
  };
}

/** Back to the file's own keys, unknown keys of the original kept (the Expert may add its own). */
export function serializeEvolution(e: Evolution, original?: string | null): string {
  let base: Record<string, unknown> = {};
  try {
    const v = original ? JSON.parse(original) : null;
    if (v && typeof v === "object" && !Array.isArray(v)) base = v as Record<string, unknown>;
  } catch {
    base = {};
  }
  const out: Record<string, unknown> = {
    ...base,
    id: e.id,
    titre: e.title,
    expert: e.expert,
    session: e.session,
    demande_par: e.askedBy,
    demande_le: e.askedAt,
    changements: e.changes,
    avant: e.before,
    apres: e.after,
    maquette: e.mockup,
    code: e.code,
    code_resume: e.codeSummary,
    developpeur: e.developer ? { nom: e.developer.name, email: e.developer.email } : null,
    etat: e.state,
    decide_par: e.decidedBy,
    decide_le: e.decidedAt,
    note: e.note,
    lien: e.link,
  };
  return JSON.stringify(out, null, 2) + "\n";
}

export type Decision = "valider" | "modifier" | "refuser";

/** The developer's answer, written in the file. */
export function decide(e: Evolution, decision: Decision, by: string, note: string | null, at: Date = new Date()): Evolution {
  const state: EvolutionState = decision === "valider" ? "validee" : decision === "modifier" ? "a-modifier" : "refusee";
  return { ...e, state, decidedBy: by, decidedAt: at.toISOString(), note: note?.trim() ? note.trim().slice(0, 600) : null };
}

/** What the decision tells the Expert, in the conversation, so it acts on it (hand the code over, rework it, drop it). */
export function decisionMessage(e: Evolution, decision: Decision, note: string | null): string {
  const what = `« ${e.title} »`;
  const dev = e.developer?.name ?? "notre développeur";
  const why = note?.trim() ? `\n${note.trim()}` : "";
  // Short, in the member's own words: what to do next is in the Expert's skill (evolution-de-l-app-du-client).
  if (decision === "valider") return `Je valide ${what}, tu peux l'envoyer à ${dev}.${why}`;
  if (decision === "modifier") return `Je voudrais une modification sur ${what} :${why || " je vous explique."}`;
  return `Je refuse ${what}, on ne met rien en ligne.${why}`;
}

/** The four steps the card shows, and how far it got. */
export function evolutionSteps(e: Evolution): { label: string; status: "done" | "current" | "todo" | "stopped" }[] {
  const check = "Votre validation";
  const s = e.state;
  return [
    { label: "Demande", status: "done" },
    { label: "Maquette et code", status: s === "a-modifier" ? "current" : "done" },
    { label: check, status: s === "a-valider" ? "current" : s === "refusee" ? "stopped" : s === "a-modifier" ? "todo" : "done" },
    { label: "En ligne", status: s === "en-ligne" ? "done" : s === "validee" ? "current" : "todo" },
  ];
}

export const STATE_LABEL: Record<EvolutionState, string> = {
  "a-valider": "À valider",
  validee: "Validée, mise en ligne en cours",
  "a-modifier": "Modification demandée",
  refusee: "Refusée",
  "en-ligne": "En ligne",
};
