// Sécurité (Leslie, 13/12): for each Expert and each kind of action, whether it acts alone, asks first or never does
// it; which mailboxes the Experts may send from, and which Experts use each one. The back office keeps it
// (`/api/v1/app/security`, contract in docs/plans/securite-et-chat-entreprise.md) and the engine applies it.
// Pure: `node --test`.

export type Autonomy = "auto" | "accord" | "jamais";
export const AUTONOMIES: readonly Autonomy[] = ["auto", "accord", "jamais"];
export const AUTONOMY_LABELS: Record<Autonomy, string> = { auto: "Autonome", accord: "Accord", jamais: "Jamais" };

export interface ActionKind {
  id: string;
  label: string;
  /** A lucide icon name. */
  icon: string;
}

/** The actions, in four families, as the approval cards name them. */
export const FAMILIES: readonly { label: string; actions: readonly ActionKind[] }[] = [
  {
    label: "Lire et chercher",
    actions: [
      { id: "web_search", label: "Chercher sur le web", icon: "search" },
      { id: "web_read", label: "Lire un site", icon: "globe" },
      { id: "mail_read", label: "Lire les e-mails", icon: "mail-open" },
      { id: "calendar_read", label: "Lire l’agenda", icon: "calendar" },
      { id: "drive_read", label: "Lire le Drive", icon: "folder-open" },
      { id: "tools_read", label: "Lire les autres outils", icon: "plug" },
    ],
  },
  {
    label: "Préparer",
    actions: [
      { id: "draft", label: "Écrire un brouillon", icon: "file-pen" },
      { id: "doc_create", label: "Créer un document", icon: "file-plus" },
      { id: "drive_write", label: "Déposer dans le Drive", icon: "upload" },
      { id: "calendar_write", label: "Créer un rendez-vous", icon: "calendar-plus" },
      { id: "routine_create", label: "Créer une routine", icon: "repeat" },
      { id: "form_fill", label: "Remplir un formulaire", icon: "pencil-line" },
    ],
  },
  {
    label: "Envoyer et publier",
    actions: [
      { id: "mail_send", label: "Envoyer un e-mail", icon: "mail" },
      { id: "mail_reply", label: "Répondre à un e-mail", icon: "reply" },
      { id: "whatsapp_send", label: "Écrire sur WhatsApp", icon: "message-circle" },
      { id: "chat_send", label: "Écrire sur Slack ou Teams", icon: "hash" },
      { id: "social_post", label: "Publier sur les réseaux", icon: "megaphone" },
      { id: "social_reply", label: "Répondre sur les réseaux", icon: "messages-square" },
      { id: "link_share", label: "Partager un lien", icon: "link" },
    ],
  },
  {
    label: "Sensible",
    actions: [
      { id: "file_delete", label: "Supprimer un fichier", icon: "trash-2" },
      { id: "mail_delete", label: "Supprimer un e-mail", icon: "mail-x" },
      { id: "pay", label: "Payer", icon: "credit-card" },
      { id: "access_change", label: "Changer un accès", icon: "key-round" },
    ],
  },
];
export const ACTIONS: readonly ActionKind[] = FAMILIES.flatMap((f) => f.actions);
const ACTION_IDS = new Set(ACTIONS.map((a) => a.id));

/** Leslie, option B (13/12): paying, deleting or changing an access always waits for someone, never « Autonome ». */
export const NEVER_ALONE: ReadonlySet<string> = new Set(FAMILIES[3].actions.map((a) => a.id));
/** The choices a cell offers. */
export const choicesFor = (action: string): readonly Autonomy[] => (NEVER_ALONE.has(action) ? AUTONOMIES.filter((v) => v !== "auto") : AUTONOMIES);

/** What Yelema applies before anyone changes anything: reading and preparing alone, the rest asks, the sensitive never. */
export function defaultAutonomy(action: string): Autonomy {
  const family = FAMILIES.findIndex((f) => f.actions.some((a) => a.id === action));
  return family <= 1 ? "auto" : family === 2 ? "accord" : "jamais";
}

export interface Sender {
  address: string;
  /** « gmail », « outlook », « agentmail » (the Expert's own address)… */
  provider: string;
  enabled: boolean;
  /** The Experts (catalogue keys) that write from it; none by default, chosen by the admin. */
  experts: string[];
}

export interface SecuritySettings {
  /** expert key → action id → autonomy; a missing cell is `defaultAutonomy`. */
  autonomy: Record<string, Record<string, Autonomy>>;
  senders: Sender[];
  /** Sends per Expert and per day, all channels together. */
  dailyCap: number;
}

export const CAP_MIN = 1;
export const CAP_MAX = 500;

const isAutonomy = (v: unknown): v is Autonomy => typeof v === "string" && (AUTONOMIES as readonly string[]).includes(v);
const KEY = /^[a-z0-9_-]{1,64}$/;
// Loose on purpose: an address the back office keeps (international domain, unusual ending) must come back as is.
const EMAIL = /^[^\s@<>,;"]{1,64}@[^\s@<>,;"]{1,190}\.[^\s@<>,;".]{2,}$/u;

/** The back office's answer, or the browser's save, read field by field; anything unknown is dropped. */
/** A settings body sent by the page: whole, or refused (never an empty grid that would wipe the saved one). */
export function isSecurityBody(raw: unknown): boolean {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
  return !!r && !!r.autonomy && typeof r.autonomy === "object" && !Array.isArray(r.autonomy) && Array.isArray(r.senders) && typeof r.dailyCap === "number";
}

export function parseSecurity(raw: unknown): SecuritySettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const autonomy: SecuritySettings["autonomy"] = {};
  const a = (r.autonomy && typeof r.autonomy === "object" ? r.autonomy : {}) as Record<string, unknown>;
  for (const [expert, row] of Object.entries(a)) {
    if (!KEY.test(expert) || !row || typeof row !== "object") continue;
    const cells: Record<string, Autonomy> = {};
    for (const [action, v] of Object.entries(row as Record<string, unknown>))
      if (ACTION_IDS.has(action) && isAutonomy(v) && !(v === "auto" && NEVER_ALONE.has(action))) cells[action] = v;
    autonomy[expert] = cells;
  }
  const senders: Sender[] = [];
  for (const s of Array.isArray(r.senders) ? r.senders.slice(0, 50) : []) {
    const o = (s && typeof s === "object" ? s : {}) as Record<string, unknown>;
    if (typeof o.address !== "string" || !EMAIL.test(o.address.trim())) continue;
    senders.push({
      address: o.address.trim(),
      provider: typeof o.provider === "string" && KEY.test(o.provider) ? o.provider : "email",
      enabled: o.enabled === true,
      experts: Array.isArray(o.experts) ? [...new Set(o.experts.filter((k): k is string => typeof k === "string" && KEY.test(k)))].slice(0, 50) : [],
    });
  }
  const cap = typeof r.dailyCap === "number" && Number.isInteger(r.dailyCap) ? Math.min(CAP_MAX, Math.max(CAP_MIN, r.dailyCap)) : 50;
  return { autonomy, senders, dailyCap: cap };
}

/** One cell as it applies. */
export const autonomyOf = (s: SecuritySettings, expert: string, action: string): Autonomy => s.autonomy[expert]?.[action] ?? defaultAutonomy(action);

/** Every cell of every Expert set to one value (« Pour tous »). */
export function setAll(s: SecuritySettings, experts: readonly string[], value: Autonomy): SecuritySettings {
  const cell = (id: string): Autonomy => (value === "auto" && NEVER_ALONE.has(id) ? "accord" : value);
  // The Experts not on screen keep their row.
  return { ...s, autonomy: { ...s.autonomy, ...Object.fromEntries(experts.map((e) => [e, Object.fromEntries(ACTIONS.map((a) => [a.id, cell(a.id)]))])) } };
}

export function setCell(s: SecuritySettings, expert: string, action: string, value: Autonomy): SecuritySettings {
  if (value === "auto" && NEVER_ALONE.has(action)) return s;
  return { ...s, autonomy: { ...s.autonomy, [expert]: { ...s.autonomy[expert], [action]: value } } };
}

/** An Expert added to or taken off an address; several Experts may share one mailbox. */
export function setSenderExpert(s: SecuritySettings, address: string, expert: string, on: boolean): SecuritySettings {
  return {
    ...s,
    senders: s.senders.map((x) => (x.address !== address ? x : { ...x, experts: on ? [...new Set([...x.experts, expert])] : x.experts.filter((e) => e !== expert) })),
  };
}
