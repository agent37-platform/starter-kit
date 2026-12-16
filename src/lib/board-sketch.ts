import rough from "roughjs";
import type { Options } from "roughjs/bin/core";
import { FRAME_LOOK, type Board, type BoardFrame, type BoardNote, type Drawing } from "./whiteboard.ts";

// Le tableau blanc dessiné à la main (Leslie, 15/12, option A) : l'Expert écrit ses cadres et ses notes, l'app les
// met en page et les trace. Rien ne dépend du navigateur ici : les mêmes notes rendent toujours les mêmes traits
// (graine tirée de la clé), et un trait déjà posé garde sa clé, donc ne se redessine pas quand le tableau s'enrichit.

/** Deux encres suivent le thème : le feutre (le texte) et la couleur de l'entreprise (titres, dessins). */
export const INK = "ink";
export const BRAND = "brand";
const CORAL = "#E4765A";
const GREEN = "#1F9D6B";

type Base = { key: string; color: string };
export type SketchPath = Base & { kind: "path"; d: string; width: number };
export type SketchText = Base & { kind: "text"; x: number; y: number; size: number; text: string; anchor: "start" | "middle" };
export type SketchItem = SketchPath | SketchText;
export interface Sketch {
  width: number;
  height: number;
  items: SketchItem[];
}

const generator = rough.generator();
/** Les largeurs de Caveat gras, en centièmes de cadratin, de l'espace à « ~ » : lues dans le fichier de la police. */
const WIDTHS = "24 21 24 56 45 60 56 12 33 33 36 45 20 33 20 33 45 45 45 45 45 43 47 45 45 44 20 20 45 45 45 37 64 51 52 48 59 53 47 49 57 41 32 51 43 73 62 50 47 49 54 50 46 48 49 72 52 50 52 33 33 33 45 45 35 45 44 36 40 33 30 36 47 20 21 37 18 57 46 36 38 38 36 35 33 37 33 52 34 34 32 33 33 33 45".split(" ").map(Number);
const charWidth = (c: string) => WIDTHS[(c === "’" ? "'" : c.normalize("NFD")).charCodeAt(0) - 32] ?? 72;
const COLUMN = 500;
const GAP = 70;
const MARGIN = 36;
const LINE = 1.12;

const seedOf = (key: string) => [...key].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7) % 2147483646 + 1;
export const textWidth = (s: string, size: number) => [...s].reduce((w, c) => w + charWidth(c), 0) * (size / 100);

/** Coupe aux mots ; un mot plus long que la ligne est coupé, jamais perdu. */
export function wrap(s: string, size: number, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of s.split(" ")) {
    const longer = line ? `${line} ${word}` : word;
    if (textWidth(longer, size) <= width) {
      line = longer;
      continue;
    }
    if (line) lines.push(line);
    line = "";
    for (const c of word) {
      if (line && textWidth(line + c, size) > width) {
        lines.push(line);
        line = "";
      }
      line += c;
    }
  }
  return line ? [...lines, line] : lines;
}

/** Un crayon posé à un endroit du tableau : tout ce qu'il trace est décalé et rangé dans l'ordre du geste. */
class Pen {
  readonly items: SketchItem[];
  readonly x: number;
  readonly y: number;
  readonly key: string;
  constructor(items: SketchItem[], x: number, y: number, key: string) {
    this.items = items;
    this.x = x;
    this.y = y;
    this.key = key;
  }
  at(x: number, y: number, key: string) {
    return new Pen(this.items, this.x + x, this.y + y, `${this.key}/${key}`);
  }
  text(x: number, y: number, size: number, text: string, color = INK, anchor: "start" | "middle" = "start") {
    this.items.push({ kind: "text", key: `${this.key}/t:${text}@${Math.round(x)},${Math.round(y)}`, color, x: this.x + x, y: this.y + y, size, text, anchor });
  }
  private put(name: string, color: string, width: number, make: (o: Options) => ReturnType<typeof generator.line>, extra: Options = {}) {
    const key = `${this.key}/${name}`;
    const shape = make({ roughness: 1.4, bowing: 1.5, strokeWidth: width, stroke: color, seed: seedOf(key), ...extra });
    generator.toPaths(shape).forEach((p, i) => this.items.push({ kind: "path", key: `${key}:${i}`, color, d: p.d, width: p.stroke === color && p.fill !== color ? width : 1.4 }));
  }
  line(name: string, x1: number, y1: number, x2: number, y2: number, color = INK, width = 2.6) {
    this.put(name, color, width, (o) => generator.line(this.x + x1, this.y + y1, this.x + x2, this.y + y2, o));
  }
  rect(name: string, x: number, y: number, w: number, h: number, color = INK, extra?: Options) {
    this.put(name, color, 2.6, (o) => generator.rectangle(this.x + x, this.y + y, w, h, o), extra);
  }
  oval(name: string, cx: number, cy: number, w: number, h: number, color = INK, width = 2.6) {
    this.put(name, color, width, (o) => generator.ellipse(this.x + cx, this.y + cy, w, h, o));
  }
  poly(name: string, points: [number, number][], color = INK, closed = false, extra?: Options) {
    const at = points.map(([x, y]): [number, number] => [this.x + x, this.y + y]);
    this.put(name, color, 2.6, (o) => (closed ? generator.polygon(at, o) : generator.linearPath(at, o)), extra);
  }
  arrow(x1: number, y1: number, x2: number, y2: number, color = CORAL) {
    // Une flèche courte (téléphone, trois dessins de front) reste presque droite, avec une pointe à sa taille.
    const reach = Math.abs(x2 - x1);
    const top = Math.min(y1, y2) - Math.min(26, reach * 0.16);
    const tip = Math.min(1, reach / 90);
    this.put("fleche", color, 2.8, (o) => generator.curve([[this.x + x1, this.y + y1], [this.x + (x1 + x2) / 2, this.y + top], [this.x + x2, this.y + y2]], o));
    this.poly("pointe", [[x2 - 17 * tip, y2 - 13 * tip], [x2, y2], [x2 - 17 * tip, y2 + 9 * tip]], color);
  }
}

const hatch = (color: string): Options => ({ fill: color, fillStyle: "hachure", hachureGap: 8, fillWeight: 1.2 });

/** Chaque dessin tient dans un carré de 100. */
const DRAW: Record<Drawing, (p: Pen, c: string) => void> = {
  boutique(p, c) {
    p.rect("murs", 8, 38, 84, 56, c);
    p.poly("toit", [[2, 38], [14, 10], [86, 10], [98, 38]], c, true, hatch(c));
    p.rect("porte", 18, 58, 20, 36, c);
    p.rect("vitrine", 50, 54, 32, 20, c);
  },
  personne(p, c) {
    p.oval("tete", 50, 20, 24, 26, c);
    p.line("corps", 50, 34, 50, 68, c);
    p.line("bras", 30, 48, 70, 46, c);
    p.poly("jambes", [[36, 96], [50, 68], [64, 96]], c);
  },
  equipe(p, c) {
    for (const [i, x] of [18, 50, 82].entries()) {
      p.oval(`tete${i}`, x, 28, 20, 22, c);
      p.line(`corps${i}`, x, 40, x, 68, c);
      p.line(`bras${i}`, x - 13, 52, x + 13, 50, c);
      p.poly(`jambes${i}`, [[x - 10, 92], [x, 68], [x + 10, 92]], c);
    }
  },
  argent(p, c) {
    for (const [i, y] of [80, 62, 44].entries()) p.oval(`piece${i}`, 50, y, 70, 24, c);
    p.oval("haut", 50, 28, 70, 24, c);
  },
  graphique(p, c) {
    p.poly("axes", [[8, 8], [8, 92], [96, 92]], c);
    for (const [i, h] of [22, 40, 64].entries()) p.rect(`barre${i}`, 20 + i * 25, 92 - h, 16, h, c, hatch(c));
  },
  camion(p, c) {
    p.rect("caisse", 4, 28, 56, 44, c);
    p.poly("cabine", [[60, 72], [60, 42], [80, 42], [96, 58], [96, 72]], c, true);
    p.oval("roue1", 24, 78, 20, 20, c);
    p.oval("roue2", 78, 78, 20, 20, c);
  },
  document(p, c) {
    p.poly("page", [[20, 6], [64, 6], [82, 24], [82, 94], [20, 94]], c, true);
    for (const [i, y] of [38, 54, 70].entries()) p.line(`ligne${i}`, 32, y, 70, y, c, 2);
  },
  telephone(p, c) {
    p.rect("coque", 28, 4, 44, 92, c);
    p.line("ecran", 28, 78, 72, 78, c, 2);
    p.oval("bouton", 50, 87, 7, 7, c);
  },
  idee(p, c) {
    p.oval("ampoule", 50, 38, 52, 54, c);
    p.poly("culot", [[40, 66], [40, 84], [60, 84], [60, 66]], c);
    p.line("rayon1", 10, 38, 0, 38, c);
    p.line("rayon2", 90, 38, 100, 38, c);
    p.line("rayon3", 20, 8, 13, 1, c);
    p.line("rayon4", 80, 8, 87, 1, c);
  },
  cible(p, c) {
    for (const [i, d] of [86, 54, 22].entries()) p.oval(`cercle${i}`, 48, 54, d, d, c);
    p.line("trait", 48, 54, 94, 8, c, 3);
  },
  calendrier(p, c) {
    p.rect("page", 10, 16, 80, 76, c);
    p.line("haut", 10, 36, 90, 36, c);
    p.line("anneau1", 30, 6, 30, 24, c);
    p.line("anneau2", 70, 6, 70, 24, c);
    p.poly("coche", [[34, 64], [46, 76], [68, 50]], c);
  },
  carton(p, c) {
    p.rect("boite", 10, 30, 80, 60, c);
    p.line("rabat", 10, 48, 90, 48, c);
    p.line("ruban", 50, 30, 50, 48, c);
  },
  usine(p, c) {
    p.poly("murs", [[4, 94], [4, 46], [30, 62], [30, 46], [56, 62], [56, 46], [72, 56], [72, 10], [88, 10], [88, 94]], c, true);
    p.rect("porte", 38, 72, 18, 22, c);
  },
  etoile(p, c) {
    p.poly("etoile", [[50, 4], [63, 37], [98, 39], [70, 61], [80, 95], [50, 75], [20, 95], [30, 61], [2, 39], [37, 37]], c, true, hatch(c));
  },
};

const TITLE = 34;
const BODY = 31;
const SMALL = 25;

/** Un dessin ramené à `size` : les mêmes formes, tracées plus petit. */
function drawn(p: Pen, drawing: Drawing, x: number, y: number, size: number, color: string): void {
  const items: SketchItem[] = [];
  const key = `${p.key}/${drawing}`;
  DRAW[drawing](new Pen(items, 0, 0, key), color);
  const k = size / 100;
  // Les chemins de roughjs sont absolus (M, L, C) : chaque paire de nombres se ramène telle quelle.
  for (const it of items) {
    if (it.kind !== "path") continue;
    let i = 0;
    p.items.push({ ...it, d: it.d.replace(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi, (n) => String(Math.round((Number(n) * k + (i++ % 2 ? p.y + y : p.x + x)) * 10) / 10)) });
  }
}

function marker(p: Pen, frame: BoardFrame, color: string): void {
  switch (frame.kind) {
    case "actions":
      return p.rect("case", 2, -23, 23, 23, color);
    case "decisions":
      return p.poly("coche", [[2, -12], [11, -2], [28, -26]], GREEN);
    case "risques":
      p.poly("triangle", [[15, -30], [30, -1], [0, -1]], CORAL, true);
      return p.text(15, -5, 24, "!", CORAL, "middle");
    case "questions":
      return p.text(15, 0, 40, "?", color, "middle");
    case "idees":
      return drawn(p, "idee", 0, -30, 32, color);
    default:
      return p.line("tiret", 4, -9, 22, -10, color, 3);
  }
}

/** Une note sur sa ligne : marque ou dessin, texte, puis ce qui la barre, l'entoure ou l'interroge. Rend sa hauteur. */
function row(p: Pen, frame: BoardFrame, n: BoardNote, width: number): number {
  const color = FRAME_LOOK[frame.kind].line;
  const said = frame.kind === "actions" && n.by ? `${n.by} : ${n.text}` : n.text;
  const big = n.circled && said.length <= 14;
  const size = big ? 58 : BODY;
  const left = n.drawing ? 84 : big ? 30 : 44;
  const top = n.drawing ? 46 : big ? 62 : BODY;
  const lines = wrap(said, size, width - left - (n.unsure ? 40 : 0) - (big ? 30 : 0));
  if (n.drawing) drawn(p, n.drawing, 0, 0, 66, color);
  else if (!big) marker(p.at(0, top, "marque"), frame, color);
  const ink = n.circled ? CORAL : INK;
  lines.forEach((l, i) => p.text(left, top + i * size * LINE, size, l, ink));
  const longest = Math.max(...lines.map((l) => textWidth(l, size)));
  const bottom = top + (lines.length - 1) * size * LINE;
  if (n.unsure) p.text(left + textWidth(lines.at(-1) ?? "", size) + 14, bottom + 4, size + 16, "?", CORAL);
  if (n.circled) p.oval("cercle", left + longest / 2, (top - size * 0.3 + bottom - size * 0.3) / 2, longest + 56, bottom - top + size * 1.7, CORAL, 3.2);
  if (n.struck) lines.forEach((l, i) => {
    const y = top + i * size * LINE - size * 0.3;
    p.line(`barre${i}`, left - 8, y + 4, left + textWidth(l, size) + 4, y - 3, CORAL, 3.2);
  });
  const meta = [frame.kind === "actions" ? null : n.by, n.when].filter(Boolean).join(", ");
  let end = bottom + (n.circled ? size * 0.55 : 0);
  if (meta) {
    end += SMALL * 1.15;
    p.text(left, end, SMALL, wrap(meta, SMALL, width - left)[0] ?? "", color);
  }
  return Math.max(end + 20, n.drawing ? 84 : 0);
}

/** Frise à l'horizontale quand tout tient : la date au-dessus, l'étape dessous, un drapeau sur la dernière. */
function timeline(p: Pen, frame: BoardFrame, width: number): number {
  const color = FRAME_LOOK.calendrier.line;
  const step = width / frame.notes.length;
  p.line("frise", 0, 50, width, 48, BRAND, 3.4);
  frame.notes.forEach((n, i) => {
    const q = p.at(step * (i + 0.5), 0, n.id);
    const last = i === frame.notes.length - 1;
    const c = last ? CORAL : color;
    q.line("repere", 0, 38, 0, 62, c, 4);
    if (n.when) q.text(0, 28, SMALL + 2, n.when, c, "middle");
    q.text(0, 94, BODY - 2, n.text, last ? CORAL : INK, "middle");
    if (n.struck) q.line("barre", -textWidth(n.text, BODY - 2) / 2, 88, textWidth(n.text, BODY - 2) / 2, 80, CORAL, 3.2);
    if (last) q.poly("drapeau", [[step / 2 - 26, 48], [step / 2 - 26, 4], [step / 2 - 2, 14], [step / 2 - 24, 24]], CORAL);
  });
  return 114;
}
const fitsTimeline = (f: BoardFrame, width: number) =>
  f.notes.length > 1 && f.notes.length <= 5 && f.notes.every((n) => textWidth(n.text, BODY - 2) < width / f.notes.length - 8 && textWidth(n.when ?? "", SMALL + 2) < width / f.notes.length - 8);

/** Des dessins reliés par des flèches, trois par rangée au plus. */
function schema(p: Pen, frame: BoardFrame, width: number): number {
  const per = Math.min(3, Math.max(2, frame.notes.length));
  const cell = width / per;
  const size = 100;
  let y = 0;
  for (let i = 0; i < frame.notes.length; i += per) {
    const part = frame.notes.slice(i, i + per);
    const texts = part.map((n) => wrap(n.text, BODY - 2, cell - 10));
    const above = part.some((n) => n.arrow) ? 34 : 8;
    part.forEach((n, j) => {
      const q = p.at(cell * j, y + above, n.id);
      const mid = cell / 2;
      const c = n.circled ? CORAL : j % 2 ? FRAME_LOOK.schema.line : BRAND;
      if (n.drawing) drawn(q, n.drawing, mid - size / 2, 0, size, c);
      else q.oval("bulle", mid, size / 2, cell - 40, size - 16, c);
      texts[j].forEach((l, k) => q.text(mid, n.drawing ? size + 28 + k * 30 : size / 2 + 10 + (k - (texts[j].length - 1) / 2) * 28, BODY - 2, l, n.circled ? CORAL : INK, "middle"));
      if (n.unsure) q.text(mid + size / 2 + 2, 28, 46, "?", CORAL);
      if (n.struck) q.line("barre", mid - 46, 88, mid + 46, 14, CORAL, 3.4);
      if (i + j < frame.notes.length - 1 && j < part.length - 1) {
        const reach = n.drawing ? size / 2 + 8 : (cell - 40) / 2 + 4;
        q.arrow(mid + reach, 52, cell + mid - reach, 50);
        if (n.arrow) q.text(cell, 6, SMALL, wrap(n.arrow, SMALL, cell - 20)[0] ?? "", CORAL, "middle");
      }
    });
    y += above + size + 44 + (Math.max(...texts.map((t) => t.length)) - 1) * 30;
  }
  return y;
}

function frameOf(p: Pen, f: BoardFrame, width: number): number {
  wrap(f.title, TITLE, width).slice(0, 1).forEach((l) => p.text(0, TITLE, TITLE, l, BRAND));
  const body = TITLE + 16;
  if (f.kind === "schema" && f.notes.length) return body + schema(p.at(0, body, "s"), f, width);
  if (f.kind === "calendrier" && fitsTimeline(f, width)) return body + timeline(p.at(0, body, "c"), f, width);
  return f.notes.reduce((y, n) => y + row(p.at(0, y, n.id), f, n, width), body);
}

/** Tout le tableau : le titre, puis les cadres en une colonne (téléphone) ou deux, chacun sous la plus courte. */
export function sketchBoard(b: Board, narrow: boolean): Sketch {
  const columns = narrow ? 1 : 2;
  const width = MARGIN * 2 + COLUMN * columns + GAP * (columns - 1);
  const items: SketchItem[] = [];
  const size = narrow ? 44 : 52;
  const root = new Pen(items, MARGIN, 8, "b");
  const title = wrap(b.title, size, width - MARGIN * 2).slice(0, 2);
  title.forEach((l, i) => root.text(0, size * (i + 1), size, l, BRAND));
  const under = size * title.length + 14;
  root.line("souligne", 0, under + 2, Math.min(width - MARGIN * 2, textWidth(title.at(-1) ?? "", size)), under - 2, CORAL, 4);
  const heights = Array<number>(columns).fill(under + 34);
  for (const f of b.frames) {
    const c = heights.indexOf(Math.min(...heights));
    const p = root.at(c * (COLUMN + GAP), heights[c], f.id);
    heights[c] += frameOf(p, f, COLUMN) + 34;
  }
  return { width, height: Math.ceil(Math.max(...heights) + 24), items };
}
