// The e-mail an approval is about, read from its text (Leslie, 19/11: « faire valider visuellement à quoi ça
// ressemblerait » before an Expert sends; RETEX Unifood: two sendings lost because nobody saw the card).
// The guard of the image writes the action on the first line, then optional « Champ : valeur » lines
// (À, Cc, Cci, Objet, Pièces jointes, À vérifier), a blank line, and the text. No imports: tested.

export interface MailPreview {
  to: string[];
  cc: string[];
  /** Copie cachée, on its own row (Leslie, 07/12 : « dans l'aperçu, montrer les gens en cc et cci »). */
  bcc: string[];
  subject: string | null;
  attachments: string[];
  /** Recipients the Expert is not sure of, with why (« Soraya Abj : rapprochée par déduction »). */
  doubts: string | null;
  /** The e-mail as it will leave, an HTML copy in the drive (image I138, « Aperçu : »), shown in the card. */
  html: string | null;
  body: string | null;
}

const SEND = /^(?:Envoyer un e-mail depuis la boîte de votre expert à|Envoyer un message avec (?:Gmail|Outlook) :)\s*(.+)$/i;
// Only the engine's own copies: a hidden drive folder, one HTML file named by its fingerprint.
const APERCU = /^~\/Livrables\/\.apercus\/[0-9a-f]{8,64}\.html$/;
// Engines before 07/12 wrote the copies on the first line (« à a@x, en copie cachée : b@x ») : read them apart.
const TAIL = /,\s*en copie( cachée)?\s*:\s*(.+?)(?=,\s*en copie|$)/gi;
const list = (v: string) => v.split(/[,;]/).map((x) => x.trim()).filter(Boolean);

/** The e-mail an approval sends, or null when the approval is not an e-mail sending. */
export function mailPreview(message: string): MailPreview | null {
  const lines = message.replace(/\r\n?/g, "\n").split("\n");
  const head = SEND.exec(lines[0]?.trim() ?? "");
  if (!head) return null;
  const first = head[1];
  const out: MailPreview = { to: list(first.split(/,\s*en copie/i)[0]), cc: [], bcc: [], subject: null, attachments: [], doubts: null, html: null, body: null };
  for (const m of first.matchAll(TAIL)) (m[1] ? out.bcc : out.cc).push(...list(m[2]));
  let i = 1;
  for (; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) break;
    const m = /^(À|A|Cc|Cci|Objet|Pièces? jointes?|PJ|À vérifier|Aperçu)\s*:\s*(.*)$/i.exec(line);
    if (!m) break;
    const key = m[1].toLowerCase();
    if (key === "à" || key === "a") out.to = list(m[2]);
    else if (key === "cc") out.cc.push(...list(m[2]));
    else if (key === "cci") out.bcc.push(...list(m[2]));
    else if (key === "objet") out.subject = m[2].trim() || null;
    else if (key.startsWith("pi") || key === "pj") out.attachments = list(m[2]);
    else if (key === "aperçu") out.html = APERCU.test(m[2].trim()) ? m[2].trim() : null;
    else out.doubts = m[2].trim() || null;
  }
  const body = lines.slice(i).join("\n").trim();
  out.body = body || null;
  return out;
}

/**
 * The body cut into plain and bold runs: the guard writes the e-mail's <b>/<strong> and titles as **…** (30/11, Leslie :
 * « l'aperçu pas ouf », bold lost). Bullets (« • ») and line breaks stay in the text, shown with pre-wrap.
 */
export function boldRuns(body: string): { text: string; bold: boolean }[] {
  return body
    .split(/\*\*([^*\n]+?)\*\*/)
    .map((text, i) => ({ text, bold: i % 2 === 1 }))
    .filter((r) => r.text);
}
