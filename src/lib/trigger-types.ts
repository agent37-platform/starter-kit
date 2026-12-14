// Types de déclencheurs des applications connectées (back-office `/app/triggers/types`) et leur réglage. Pur : `node --test`.

export type TriggerMode = "realtime" | "polling";
export type ConfigFieldType = "string" | "integer" | "number" | "boolean" | "string[]";

export interface ConfigField {
  key: string;
  title: string;
  description: string | null;
  type: ConfigFieldType;
  required: boolean;
  enum: string[] | null;
  default: string | number | boolean | string[] | null;
  minimum: number | null;
  maximum: number | null;
}

export interface TriggerType {
  slug: string;
  name: string;
  description: string;
  toolkit: string;
  mode: TriggerMode;
  requiresSetup: boolean;
  fields: ConfigField[];
}

export const MODE_LABELS: Record<TriggerMode, string> = { realtime: "en temps réel", polling: "vérifié toutes les 2 min" };
export const MODE_NOTES: Record<TriggerMode, string> = {
  realtime: "L’application prévient dès que l’événement arrive.",
  polling: "L’application est vérifiée toutes les 2 minutes environ : l’expert s’y met avec ce délai.",
};

// Gmail, Outlook et l'agenda ont leur source dédiée (filtre par expéditeur, délai) : pas de doublon dans la liste.
const DEDICATED = new Set(["gmail_new_gmail_message", "outlook_message_trigger", "googlecalendar_event_starting_soon_trigger"]);

const PREFIX = "composio:";
export const typeValue = (slug: string): string => `${PREFIX}${slug}`;
export const slugOfValue = (v: string): string | null => (v.startsWith(PREFIX) ? v.slice(PREFIX.length) : null);

/** Les types proposés, groupés par application, sans ceux qui ont une source dédiée. */
export function typeGroups(types: readonly TriggerType[]): { toolkit: string; types: TriggerType[] }[] {
  const by = new Map<string, TriggerType[]>();
  for (const t of types) if (!DEDICATED.has(t.slug)) by.set(t.toolkit, [...(by.get(t.toolkit) ?? []), t]);
  return [...by.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([toolkit, list]) => ({ toolkit, types: list }));
}

export type ConfigValues = Record<string, string | boolean>;

/** Le réglage saisi → objet envoyé ; vide = omis (Composio prend son défaut). */
export function configOf(type: TriggerType, values: ConfigValues): { config: Record<string, unknown> } | { error: string } {
  const config: Record<string, unknown> = {};
  for (const f of type.fields) {
    const raw = values[f.key];
    if (f.type === "boolean") {
      if (typeof raw === "boolean") config[f.key] = raw;
      continue;
    }
    const text = typeof raw === "string" ? raw.trim() : "";
    if (!text) {
      if (f.required) return { error: `Renseignez « ${f.title} ».` };
      continue;
    }
    if (f.type === "string[]") config[f.key] = [...new Set(text.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean))].slice(0, 20);
    else if (f.type === "string") config[f.key] = text.slice(0, 500);
    else {
      const n = Number(text.replace(",", "."));
      if (!Number.isFinite(n) || (f.type === "integer" && !Number.isInteger(n))) return { error: `« ${f.title} » attend un nombre${f.type === "integer" ? " entier" : ""}.` };
      if ((f.minimum !== null && n < f.minimum) || (f.maximum !== null && n > f.maximum)) return { error: `« ${f.title} » va de ${f.minimum ?? "…"} à ${f.maximum ?? "…"}.` };
      config[f.key] = n;
    }
  }
  return { config };
}

const SLUG_RE = /^[a-z0-9_]{3,120}$/;
const KEY_RE = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;

export const isTypeSlug = (v: unknown): v is string => typeof v === "string" && SLUG_RE.test(v);

/** Réglage transmis au back-office, qui le valide contre le schéma du type : ici seulement des valeurs simples, bornées. */
export function pickTriggerConfig(v: unknown): Record<string, unknown> | undefined {
  if (!v || typeof v !== "object" || Array.isArray(v)) return undefined;
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v as Record<string, unknown>).slice(0, 20)) {
    if (!KEY_RE.test(k)) continue;
    if (typeof x === "boolean" || (typeof x === "number" && Number.isFinite(x))) out[k] = x;
    else if (typeof x === "string") out[k] = x.slice(0, 500);
    else if (Array.isArray(x)) out[k] = x.filter((s): s is string => typeof s === "string").slice(0, 20).map((s) => s.slice(0, 200));
  }
  return out;
}
