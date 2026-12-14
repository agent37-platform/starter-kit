// An Expert the company renamed (Djénéba → Alma) never shows its catalogue name again. What the instance wrote
// before the rename keeps it: routine names, conversation titles (« Votre journée (Djénéba) »), notifications.
// They show under the new name. A person who bears that name stays as is (« M. Kouassi », « Kouassi Konan Jean »).
// No imports: tested.

export interface Rename {
  /** The names it had: the catalogue's first name and its drive folder (« Djénéba », « Djeneba »). */
  old: readonly string[];
  now: string;
}

const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "");
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Who was renamed, from the Experts' list: the old names that differ from the one shown now. */
export function renamesOf(experts: readonly { displayName: string; defaultName?: string | null; driveFolder?: string | null }[]): Rename[] {
  const out: Rename[] = [];
  for (const e of experts) {
    const now = e.displayName?.trim();
    if (!now) continue;
    const old = [...new Set([e.defaultName, e.driveFolder].filter((n): n is string => !!n?.trim()).flatMap((n) => [n.trim(), plain(n.trim())]))].filter(
      (n) => plain(n).toLowerCase() !== plain(now).toLowerCase()
    );
    if (old.length) out.push({ old, now });
  }
  return out;
}

// Before the name, a title or a first name: a person, never the Expert.
const PERSON_BEFORE = /(?:\b(?:M|Mme|Mlle|Mr|Dr|Me|Pr)\.?|\b(?:Monsieur|Madame|Mademoiselle|Docteur))\s+$/u;
// Before the name, a capitalised word inside a sentence (« Facture Jean Kouassi », « Appeler Konan Kouassi ») : a person's
// first name. A capitalised word that opens the text or a sentence (« Relance Kouassi ») is a verb, not a name.
const FIRST_NAME_BEFORE = /[^\s.!?:;«"(\[]\s+\p{Lu}[\p{Ll}'’-]+\s+$/u;
// After the name, another capitalised name: a person's full name.
const PERSON_AFTER = /^[  ]+\p{Lu}\p{Ll}/u;
// « Yao », « Yves » begin with a consonant sound; « Ybrahim » would not.
const startsWithVowel = (name: string) => /^(?:[aeiouàâéèêëîïôöùûü]|h|y(?![aeiouàâéèêëîïôöùûü]))/i.test(plain(name));

/** The text with each old name, as a whole word and meaning the Expert, replaced by the new one, in one pass. */
export function withNewNames(text: string, renames: readonly Rename[]): string {
  const byName = new Map<string, string>();
  for (const r of renames) for (const o of r.old) byName.set(o, r.now);
  if (!byName.size) return text;
  const names = [...byName.keys()].sort((a, b) => b.length - a.length).map(escape).join("|");
  const re = new RegExp(`(?<![\\p{L}\\p{N}])(?:([Dd])(?:e |['’]))?(${names})(?![\\p{L}\\p{N}])`, "gu");
  return text.replace(re, (whole: string, d: string | undefined, name: string, at: number) => {
    const end = at + whole.length;
    const before = text.slice(Math.max(0, at - 40), at);
    if (PERSON_BEFORE.test(before) || FIRST_NAME_BEFORE.test(before) || PERSON_AFTER.test(text.slice(end))) return whole;
    const now = byName.get(name) ?? name;
    // « de Djénéba » → « d’Alma », « d’Ibrahim » → « de Victor » : the French elision follows the new name.
    if (!d) return now;
    return startsWithVowel(now) ? `${d}’${now}` : `${d}e ${now}`;
  });
}

// The list the app shows, set by the Experts' provider: every title shown goes through `renamed`.
let current: Rename[] = [];
export function setRenames(next: Rename[]): void {
  current = next;
}
export function renamed(text: string): string;
export function renamed(text: string | null | undefined): string | null | undefined;
export function renamed(text: string | null | undefined): string | null | undefined {
  return text && current.length ? withNewNames(text, current) : text;
}

/** The old names a text still says, each with the Expert's new one: « Kouassi s’appelle désormais Victor ». A
 *  routine's consigne is shown as written (« Relance Kouassi » may be a client), with this line under it. */
export function namesNote(text: string | null | undefined, renames: readonly Rename[] = current): string | null {
  if (!text || !renames.length) return null;
  const said: string[] = [];
  for (const r of renames) {
    const found = r.old.find((o) => new RegExp(`(?<![\\p{L}\\p{N}])${escape(o)}(?![\\p{L}\\p{N}])`, "u").test(text));
    if (found) said.push(`${found} s’appelle désormais ${r.now}`);
  }
  return said.length ? `${said.join(", ")}.` : null;
}

