// A routine that sends on its own once the member agreed (plan routines-envois-autorises, contract §3 bis): the
// back office signs the agreement, the gateway hands it to the instance, which checks it. Every path and body of
// that contract lives here, so an adjustment stays local. No imports, so `node --test` runs it as is.

export type Portee = "destinataires" | "repondre" | "tous";
export const PORTEES: readonly Portee[] = ["destinataires", "repondre", "tous"];
export const DEFAULT_CAP = 200;
export const MIN_CAP = 1;
export const MAX_CAP = 1000;
export const MAX_RECIPIENTS = 20;

/** Back office: `POST /api/v1/app/routines/send-permission` → `{ envelope }` ; `DELETE` `{profil, job}` notes a withdrawal (never renewed). */
export const PERMISSION_PATH = "/app/routines/send-permission";
/** Back office: `POST /api/v1/app/pending-sends/approve` `{profil, id, fingerprint}` → `{ envelope }` for « once ». */
export const APPROVE_PATH = "/app/pending-sends/approve";
/** Gateway → instance: list, set (`POST {envelope}`) or withdraw (`DELETE`) a routine's agreement. */
export const routineSendsPath = (job = "", profileQuery = ""): string => `/v1/routine-sends${job ? `/${encodeURIComponent(job)}` : ""}${profileQuery}`;

/** The gateway's withdrawal: with the back office's signed withdrawal when it gave one. */
export function dropInit(envelope: Envelope | null): { method: "DELETE"; headers?: Record<string, string>; body?: string } {
  return envelope ? { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ envelope }) } : { method: "DELETE" };
}

/** The tools a routine may send through, as the guard names them (toolkits), in the order shown. */
export const CHANNEL_LABELS: Readonly<Record<string, string>> = {
  gmail: "Gmail",
  outlook: "Outlook",
  agentmail: "Adresse de l’Expert",
  whatsapp: "WhatsApp",
  slack: "Slack",
  microsoft_teams: "Teams",
  linkedin: "LinkedIn",
};
const isChannel = (v: unknown): v is string => typeof v === "string" && Object.hasOwn(CHANNEL_LABELS, v);
export const channelLabel = (c: string): string => CHANNEL_LABELS[c] ?? c;

/** The member's tools that can send, from what is plugged in (toolkit slugs), known ones only, in order. */
export function routineChannels(toolkits: readonly (string | null | undefined)[]): string[] {
  const have = new Set(toolkits.map((t) => (t ?? "").toLowerCase()));
  return Object.keys(CHANNEL_LABELS).filter((c) => have.has(c));
}

const EMAIL = /^[^\s@<>,;"]{1,64}@([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+)$/i;
const DOMAIN = /^@([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+)$/i;
const PHONE = /^\+?[0-9][0-9 .()-]{6,22}$/;

/** One typed recipient, normalised (`a@b.com`, `@b.com`, `+2250700000000`), or why it is refused. */
export function checkRecipient(raw: string): { value: string } | { error: string } {
  const v = raw.trim();
  const domain = DOMAIN.exec(v);
  if (domain) {
    // A whole webmail (@gmail.com…) is refused by the back office, whose list is the only one (tenants/vocabulary).
    return /\.[a-z]{2,}$/i.test(v) ? { value: v.toLowerCase() } : { error: `${v} : domaine incomplet.` };
  }
  if (EMAIL.test(v) && /\.[a-z]{2,}$/i.test(v)) return { value: v.toLowerCase() };
  if (PHONE.test(v)) {
    const digits = v.replace(/[^0-9]/g, "");
    const intl = v.startsWith("+") ? digits : v.startsWith("00") ? digits.slice(2) : "";
    if (!intl) return { error: `${v} : écrivez le numéro au format international (+225…).` };
    if (intl.length < 8 || intl.length > 15) return { error: `${v} : numéro incomplet.` };
    return { value: `+${intl}` };
  }
  return { error: `${v} : ni une adresse, ni un @domaine, ni un numéro.` };
}

/** A typed list (commas, semicolons, spaces or lines): the kept recipients, without duplicates, and the refusals. */
export function parseRecipients(text: string): { values: string[]; errors: string[] } {
  const values: string[] = [];
  const errors: string[] = [];
  for (const part of text.split(/[\s,;]+/)) {
    if (!part) continue;
    const r = checkRecipient(part);
    if ("error" in r) errors.push(r.error);
    else if (!values.includes(r.value)) values.push(r.value);
  }
  if (values.length > MAX_RECIPIENTS) errors.push(`${MAX_RECIPIENTS} destinataires au plus.`);
  return { values, errors };
}

/** What the member chose in the window: the scope, the tools, the daily cap. */
export interface PermissionChoice {
  portee: Portee;
  canaux: string[];
  destinataires: string[];
  plafondJour: number;
}

/** The browser's choice, checked again on the server; a sentence when it cannot be signed. */
export function checkChoice(raw: unknown): PermissionChoice | { error: string } {
  const r = obj(raw);
  const portee = r.portee;
  if (typeof portee !== "string" || !(PORTEES as readonly string[]).includes(portee)) return { error: "Choisissez à qui la routine peut écrire." };
  const canaux = Array.isArray(r.canaux) ? [...new Set(r.canaux.filter(isChannel))] : [];
  if (!canaux.length) return { error: "Choisissez au moins un outil d’envoi." };
  const cap = typeof r.plafondJour === "number" ? r.plafondJour : Number.NaN;
  if (!Number.isInteger(cap) || cap < MIN_CAP || cap > MAX_CAP) return { error: `Le plafond va de ${MIN_CAP} à ${MAX_CAP} envois par jour.` };
  if (portee !== "destinataires") return { portee: portee as Portee, canaux, destinataires: [], plafondJour: cap };
  const list = Array.isArray(r.destinataires) ? r.destinataires.filter((v): v is string => typeof v === "string") : [];
  const { values, errors } = parseRecipients(list.join("\n"));
  if (errors.length) return { error: errors[0] };
  if (!values.length) return { error: "Ajoutez au moins un destinataire." };
  return { portee: "destinataires", canaux, destinataires: values, plafondJour: cap };
}

/** The body asked of the back office; it adds the instance, the dates and the nonce, and signs. */
export function permissionBody(a: { profile: string; job: string; consigneSha256: string; choice: PermissionChoice; source: "app" | "carte" }) {
  return {
    profil: a.profile,
    job: a.job,
    consigne_sha256: a.consigneSha256,
    canaux: a.choice.canaux,
    portee: a.choice.portee,
    ...(a.choice.portee === "destinataires" ? { destinataires: a.choice.destinataires } : {}),
    plafond_jour: a.choice.plafondJour,
    source: a.source,
  };
}

export interface Envelope {
  v: 1;
  kid: string;
  payload: string;
  sig: string;
}
const B64URL = /^[A-Za-z0-9_-]+={0,2}$/;

/** The back office's `{ envelope }`, shape only: the instance verifies the signature. */
export function envelopeOf(raw: unknown): Envelope | null {
  const e = obj(obj(raw).envelope);
  const ok =
    e.v === 1 &&
    typeof e.kid === "string" && /^[A-Za-z0-9._-]{1,64}$/.test(e.kid) &&
    typeof e.payload === "string" && e.payload.length <= 16_384 && B64URL.test(e.payload) &&
    typeof e.sig === "string" && e.sig.length <= 256 && B64URL.test(e.sig);
  return ok ? { v: 1, kid: e.kid as string, payload: e.payload as string, sig: e.sig as string } : null;
}

/** Hex sha256 of the UTF-8 bytes of a routine's prompt, as the instance computes it. */
export async function consigneSha256(prompt: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(prompt));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** An agreement the instance holds for one routine (several per job: the app's, and « Toujours » additions). */
export interface RoutineGrant {
  job: string;
  portee: Portee;
  canaux: string[];
  destinataires: string[];
  plafondJour: number;
  consigneSha256: string | null;
  /** An I73 agreement, unsigned: listed recipients only, 5 per run. */
  ancien: boolean;
}
/** As the browser sees it, one per job. */
export type GrantView = Omit<RoutineGrant, "consigneSha256">;

const SHA = /^[0-9a-f]{64}$/;
/** The hash of the prompt the member was shown, as the browser sends it back. */
export const isSha256 = (v: unknown): v is string => typeof v === "string" && SHA.test(v);
const JOB = /^[A-Za-z0-9_-]{1,64}$/;
export const isJobId = (v: unknown): v is string => typeof v === "string" && JOB.test(v);
const OLD_CAP = 50; // L38 du moteur : toute la liste dans le même passage, 50 au plus

function parseGrant(raw: unknown): RoutineGrant | null {
  const r = obj(raw);
  const job = r.job ?? r.id;
  const ancien = "envelope" in r && r.envelope === null;
  const portee = !ancien && typeof r.portee === "string" && (PORTEES as readonly string[]).includes(r.portee) ? (r.portee as Portee) : "destinataires";
  const sha = r.consigne_sha256 ?? r.empreinte;
  if (!isJobId(job) || (!ancien && !isSha256(sha))) return null;
  const list = (v: unknown, max: number) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.length <= 254).slice(0, max) : []);
  const cap = Number(r.plafond_jour ?? r.plafond);
  return {
    job,
    portee,
    canaux: list(r.canaux, 20),
    destinataires: list(r.destinataires, 100),
    plafondJour: ancien ? OLD_CAP : Number.isInteger(cap) && cap > 0 ? cap : DEFAULT_CAP,
    consigneSha256: isSha256(sha) ? sha : null,
    ancien,
  };
}

/** `GET /v1/routine-sends`: the agreements, `null` when the instance or the gateway lacks the route, or "error". */
export function parseGrants(http: number, raw: unknown): { grants: RoutineGrant[] | null } | "error" {
  if (http === 404 || http === 405 || http === 501) return { grants: null };
  if (http < 200 || http >= 300) return "error";
  const b = obj(raw);
  const rows: unknown[] = Array.isArray(raw) ? raw : Array.isArray(b.data) ? b.data : Array.isArray(b.routines) ? b.routines : [];
  return { grants: rows.map(parseGrant).filter((g): g is RoutineGrant => g !== null) };
}

const WIDTH: Record<Portee, number> = { destinataires: 0, repondre: 1, tous: 2 };

/** One line per routine: the widest scope, every tool and recipient, the highest cap; « ancien » only if all are. */
export function grantViews(grants: readonly RoutineGrant[]): Record<string, GrantView> {
  const out: Record<string, GrantView> = {};
  for (const { consigneSha256: _sha, ...g } of grants) {
    const was = out[g.job];
    if (!was) {
      out[g.job] = { ...g, canaux: [...g.canaux], destinataires: [...g.destinataires] };
      continue;
    }
    const signed = [was, g].filter((x) => !x.ancien);
    out[g.job] = {
      job: g.job,
      portee: WIDTH[g.portee] > WIDTH[was.portee] ? g.portee : was.portee,
      canaux: [...new Set([...was.canaux, ...g.canaux])],
      destinataires: [...new Set([...was.destinataires, ...g.destinataires])].slice(0, 100),
      plafondJour: Math.max(...(signed.length ? signed : [was, g]).map((x) => x.plafondJour)),
      ancien: was.ancien && g.ancien,
    };
  }
  return out;
}

/** The routine's line: « Écrit seule à 3 destinataires · Gmail · 200 par jour » ; an I73 agreement says it is limited. */
export function grantLine(g: Pick<GrantView, "portee" | "canaux" | "destinataires" | "plafondJour"> & { ancien?: boolean }): string {
  const who =
    g.portee === "tous" ? "à tout destinataire" : g.portee === "repondre" ? "aux personnes qui lui écrivent" : g.destinataires.length === 1 ? `à ${g.destinataires[0]}` : `à ${g.destinataires.length} destinataires`;
  if (g.ancien) return `Accord ancien, limité : écrit seule ${who} · ${OLD_CAP} par passage`;
  return `Écrit seule ${who} · ${g.canaux.map(channelLabel).join(", ")} · ${g.plafondJour} par jour`;
}

export const CONSIGNE_CHANGED = "La consigne a changé, relisez-la avant d’autoriser.";

/** What the instance answered `POST|DELETE /v1/routine-sends/<job>`, as this app's route answers the browser. */
export function grantReply(http: number, raw: unknown): { http: number; code: string; message: string } {
  if (http >= 200 && http < 300) return { http: 200, code: "ok", message: "" };
  const r = obj(raw);
  const code = [obj(r.error).code, r.code, r.status].find((v): v is string => typeof v === "string" && /^[a-z_]{1,40}$/.test(v)) ?? "";
  if (http === 404 || http === 405 || http === 501) return { http: 409, code: "unsupported", message: "Cet Expert ne sait pas encore envoyer seul en routine. Réessayez après sa prochaine mise à jour." };
  if ((http === 403 || http === 400) && code === "consigne") return { http: 409, code: "consigne_changed", message: CONSIGNE_CHANGED };
  if (http === 409) return { http: 409, code: code || "busy", message: "La routine tourne en ce moment. Réessayez dans un instant." };
  if (http === 403 || http === 400) return { http: 409, code: code || "refused", message: "L’accord a été refusé : la consigne a peut-être changé. Rouvrez la routine et réessayez." };
  return { http: 502, code: "error", message: "L’accord n’a pas pu être enregistré. Réessayez dans un instant." };
}

function obj(v: unknown): Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}
