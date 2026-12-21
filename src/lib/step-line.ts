// The Expert opens each step of « Bien démarrer » with its progress line: « Étape 5 sur 6 : Objectifs et outils ».
// Older packs drew a bar of characters before it (« ▰▰▰▰▱▱ », « ▓▓▓░░ ») that the font rendered as a dotted smear
// (Leslie, 05/12: « pas ouf, pas beau, une autre manière visuelle de montrer les statuts des étapes »): the app reads
// the line and draws the steps itself. No imports, for `node --test`.

export interface StepLine {
  current: number;
  total: number;
  title: string;
  /** The reply without the line. */
  rest: string;
}

const BAR = "[▰▱▓▒░■□●○◼◻▮▯█◆◇⬛⬜🟩🟪⬤]";
const LINE = new RegExp(`^\\s*(?:[*_]{0,2})(?:${BAR}+\\s*)?(?:[*_]{0,2})\\s*[ÉE]tape\\s+(\\d{1,2})\\s+sur\\s+(\\d{1,2})(?:[*_]{0,2})\\s*(${BAR}+)?\\s*([:.·,\\-–—])?\\s*(.*)$`, "iu");

/** The progress line when the reply opens with one; null otherwise (a step named mid-sentence stays text). */
export function stepLine(text: string): StepLine | null {
  const lines = text.split("\n");
  const at = lines.findIndex((l) => l.trim());
  if (at < 0) return null;
  const m = LINE.exec(lines[at]);
  if (!m) return null;
  const current = Number(m[1]);
  const total = Number(m[2]);
  if (!total || total > 12 || current < 1 || current > total) return null;
  // The title ends at the first sentence when the Expert carried on on the same line.
  const tail = m[5].replace(/[*_]{2}/g, "").trim();
  // « Étape 5 sur 7. La suite… »: a full stop ends the line, no title; « : », a dash or a bar announce one.
  const titled = m[4] !== "." && m[4] !== "," && (!!m[4] || !!m[3] || tail.length <= 40);
  const cut = titled ? /^(.{2,60}?)(?:[.!?](?:\s+|$)|$)/u.exec(tail) : null;
  const title = titled ? (cut ? cut[1] : tail).trim() : "";
  const after = !titled ? tail : cut && cut[0].length < tail.length ? tail.slice(cut[0].length).trim() : "";
  const rest = [after, ...lines.slice(at + 1)].join("\n").replace(/^\s*\n/, "").trimStart();
  return { current, total, title, rest };
}
