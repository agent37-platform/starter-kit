// What the routines screens print for a routine (Leslie, 19/12, SACRI: « visuellement c'est pas possible »).
// A name written by an Expert often repeats what the screen already says: the company or the Expert in capitals
// before a dash (« SACRI – … », « VICTOR – … ») and the hour or the rhythm at the end (« (lundi 6h30) »,
// « – mise à jour 10 min »). Its sentence can carry account or form identifiers. Both are kept in the routine's
// sheet and its consigne; the list and the week show them without.
import { aboutRoutine } from "./routine-about.ts";
import type { Routine } from "./routines.ts";

const WHEN = /(\d{1,2}\s*h\s*\d{0,2}\b|\d+\s*min\b|\blundi|\bmardi|\bmercredi|\bjeudi|\bvendredi|\bsamedi|\bdimanche|jours?\s+ouvrés|\bquotidien|\bhebdo|\bchaque\b|\btoutes les\b|\btous les\b)/i;
const SHOUTED = /^[A-ZÀ-Ý0-9&'’]{3,}(?:\s+[A-ZÀ-Ý0-9&'’]{2,})*\s*[–—-]\s+/u;

const tidy = (s: string) => s.replace(/\s{2,}/g, " ").replace(/\s+([,.])/g, "$1").trim();
const capital = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

export function routineTitle(name: string): string {
  let t = name.trim().replace(SHOUTED, "");
  t = t.replace(/\s*\(([^()]*)\)\s*$/, (m, inside: string) => (WHEN.test(inside) ? "" : m));
  const dash = t.match(/^(.{8,}?)\s+[–—-]\s+([^–—]+)$/);
  if (dash && WHEN.test(dash[2])) t = dash[1];
  t = tidy(t);
  return t.length >= 4 ? capital(t) : name.trim();
}

const IDS = /(\bca_[A-Za-z0-9]+|\baccount\b|\bcompte\s+ca_|\b\d{8,}\b|lecture seule)/i;
const RHYTHM = /^(toutes les \d+\s*min(?:utes)?|tous les jours|chaque (?:jour(?: ouvré)?|matin|soir|semaine|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)(?:[^,]{0,30})?),\s*/i;

export function plainLine(text: string): string {
  let t = text.trim().replace(/^tâche\s*:\s*/i, "");
  t = t.replace(/\s*\([^()]*\)/g, (m) => (IDS.test(m) ? "" : m));
  t = t.replace(/\s*\b\d{8,}\b/g, "");
  t = t.replace(/\s*\((?:Africa|Europe|America|Asia)\/[^()]*\)/g, "");
  t = t.replace(RHYTHM, "");
  // « Lundi 6h30 et 6h40 : … », the hours the screen already shows
  t = t.replace(/^[^:.]{0,40}\b\d{1,2}\s*h\s*\d{0,2}\b[^:.]{0,30}:\s*/i, "");
  return capital(tidy(t));
}

export const routineLine = (r: Pick<Routine, "name" | "task" | "summary">): string => plainLine(aboutRoutine(r));
