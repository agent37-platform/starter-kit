// The request to open the company chat, as the browser sends it: short choices, each list bounded, one free note.
// No imports, so `node --test` runs it as is.

export const PEOPLE = ["Moins de 10", "10 à 25", "25 à 50", "50 à 100", "Plus de 100"] as const;
export const DEPARTMENTS = ["Direction", "Commercial", "Marketing", "Finance", "Ressources humaines", "Service client", "Opérations", "Technique"] as const;
export const ROLES = ["Dirigeants", "Responsables d’équipe", "Collaborateurs", "Assistants", "Stagiaires"] as const;
export const SENIORITY = ["Moins d’un an", "1 à 3 ans", "3 à 10 ans", "Plus de 10 ans"] as const;
export const NETWORKS = ["WhatsApp", "Teams", "Slack", "Telegram", "E-mail"] as const;

/** What an admin says when asking to open the company chat: every field a short choice or a short « Autre ». */
export interface CompanyChatRequestBody {
  people: string;
  departments: string[];
  roles: string[];
  seniority: string[];
  networks: string[];
  note: string;
}

const text = (v: unknown, max: number): string | null => (typeof v === "string" && v.trim() && v.trim().length <= max ? v.trim() : null);
const list = (v: unknown): string[] =>
  Array.isArray(v) ? [...new Set(v.map((x) => text(x, 60)).filter((x): x is string => !!x))].slice(0, 20) : [];

/** The request, or null when the number of colleagues is missing. A choice « Autre » arrives as its own words. */
export function parseCompanyChatRequest(raw: unknown): CompanyChatRequestBody | null {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const people = text(r.people, 60);
  if (!people) return null;
  return {
    people,
    departments: list(r.departments),
    roles: list(r.roles),
    seniority: list(r.seniority),
    networks: list(r.networks),
    note: typeof r.note === "string" ? r.note.trim().slice(0, 500) : "",
  };
}
