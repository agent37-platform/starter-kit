import sharp from "sharp";
import { clientIp, rateWindow } from "@/lib/guest-access";
import { memo } from "@/lib/memo";
import { isMailPhotoSource, mayFetchFace } from "@/lib/meetings/email-icons";
import { isHexColor } from "@/lib/meetings/minutes-palette";

// `GET /api/meetings/photo/visage.png?u=…&n=DJ&c=301667` — the Expert's face in a compte rendu, as a real PNG
// (Leslie, 07/12): mail apps opened by the participants do not all show WebP, and the catalogue's « avatar.png »
// is WebP inside. Public like the mail's other images; only Yelema hosts are fetched. When the face cannot be
// read, the initials on the company's colour, as the app shows them.

const SIZE = 128;
const MAX_SOURCE_BYTES = 2 * 1024 * 1024;
const MAX_PIXELS = 4096 * 4096;
const faces = memo<Uint8Array>({ ttlMs: 24 * 60 * 60_000, maxEntries: 300 });
const newFaces = rateWindow(30, 60_000);

const png = (body: Uint8Array, cache = "public, max-age=86400") =>
  new Response(body as BodyInit, { headers: { "Content-Type": "image/png", "Cache-Control": cache } });

async function fromSource(url: string): Promise<Uint8Array> {
  const res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(6_000) });
  if (!res.ok) throw new Error(`face: ${res.status}`);
  const body = Buffer.from(await res.arrayBuffer());
  if (body.byteLength > MAX_SOURCE_BYTES) throw new Error("face: too large");
  return new Uint8Array(await sharp(body, { limitInputPixels: MAX_PIXELS }).resize(SIZE, SIZE, { fit: "cover", position: "top" }).png().toBuffer());
}

async function initialsFace(letters: string, color: string): Promise<Uint8Array> {
  const text = letters.replace(/[^\p{L}\p{N}]/gu, "").slice(0, 2).toUpperCase() || "?";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}"><circle cx="64" cy="64" r="64" fill="${color}"/><text x="64" y="64" dy=".35em" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="48" font-weight="700" fill="#ffffff">${text}</text></svg>`;
  return new Uint8Array(await sharp(Buffer.from(svg)).png().toBuffer());
}

export async function GET(request: Request): Promise<Response> {
  const q = new URL(request.url).searchParams;
  const source = q.get("u") ?? "";
  const color = `#${q.get("c") ?? ""}`.toLowerCase();
  const fill = isHexColor(color) ? color : "#301667";
  const letters = q.get("n") ?? "";
  // An <img> in a mail: past the rate, the initials (never cached) rather than a 429 shown as a broken image.
  const withinRate = () => newFaces(clientIp(request.headers, process.env.VERCEL === "1") || "?", Date.now()).ok;
  if (!mayFetchFace(source, (s) => faces.peek(s) !== undefined, withinRate)) {
    return png(await initialsFace(letters, fill), isMailPhotoSource(source) ? "no-store" : undefined);
  }
  try {
    return png(await faces.get(source, () => fromSource(source)));
  } catch (e) {
    console.error("[meetings] photo:", e instanceof Error ? e.message : e);
    return png(await initialsFace(letters, fill), "public, max-age=600");
  }
}

export const runtime = "nodejs";
