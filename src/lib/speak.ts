// « Écouter » : ce que la route relaie au back-office, qui relit tout (longueur, expert, espace).

/** Le back-office lit 20 000 caractères au plus. */
export const SPEAK_MAX_CHARS = 20_000;
const EXPERT = /^[a-z0-9][a-z0-9_-]{0,63}$/;

/** Le corps `{ text, expert }` validé, ou null s'il n'y a rien de lisible. Un texte trop long est coupé. */
export function speakRequest(raw: string): { text: string; expert: string | null } | null {
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return null;
  }
  const { text, expert } = (body ?? {}) as { text?: unknown; expert?: unknown };
  if (typeof text !== "string" || !text.trim()) return null;
  return { text: text.trim().slice(0, SPEAK_MAX_CHARS), expert: typeof expert === "string" && EXPERT.test(expert) ? expert : null };
}
