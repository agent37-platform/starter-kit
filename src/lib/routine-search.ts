// Search in the routines tab (Leslie, 19/12: « on peut pas rechercher une routine, surtout quand y'en a bcp »).
// A routine matches when every word typed is found in its name, in the plain sentence the member sees, or in the
// name of its Expert; accents, case and apostrophes do not count.
import { aboutRoutine } from "./routine-about.ts";
import type { Routine } from "./routines.ts";

export const fold = (s: string): string =>
  s.normalize("NFD").replace(/\p{M}/gu, "").replace(/[’‘`]/g, "'").toLowerCase();

const words = (q: string): string[] => fold(q).split(/\s+/).filter(Boolean);

export function matchesRoutine(r: Pick<Routine, "name" | "task" | "summary">, query: string, expertName = ""): boolean {
  const asked = words(query);
  if (!asked.length) return true;
  const text = fold([r.name, aboutRoutine(r), r.summary, expertName].join(" "));
  return asked.every((w) => text.includes(w));
}

export function searchRoutines<T extends Pick<Routine, "name" | "task" | "summary">>(list: T[], query: string, expertName = ""): T[] {
  return words(query).length ? list.filter((r) => matchesRoutine(r, query, expertName)) : list;
}
