import "server-only";
import sharp from "sharp";
import { isMailPhotoSource } from "@/lib/meetings/email-icons";
import { memo } from "@/lib/memo";

// The Recall bot's camera: the Expert's face, centred on a 16:9 frame (1280×720, what Meet and Teams show at most),
// as a base64 JPEG. Only a face on a Yelema host is fetched.

const WIDTH = 1280;
const HEIGHT = 720;
const FACE = 480;
const BACKGROUND = "#202124";
const MAX_SOURCE_BYTES = 2 * 1024 * 1024;
const MAX_PIXELS = 4096 * 4096;
const FETCH_TIMEOUT_MS = 6_000;

const frames = memo<string>({ ttlMs: 6 * 60 * 60_000, maxEntries: 200 });

async function frameOf(url: string): Promise<string> {
  const res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`camera: ${res.status}`);
  if (Number(res.headers.get("content-length") ?? 0) > MAX_SOURCE_BYTES) throw new Error("camera: too large");
  const source = Buffer.from(await res.arrayBuffer());
  if (source.byteLength > MAX_SOURCE_BYTES) throw new Error("camera: too large");
  const face = await sharp(source, { limitInputPixels: MAX_PIXELS }).resize(FACE, FACE, { fit: "cover", position: "top" }).png().toBuffer();
  const frame = await sharp({ create: { width: WIDTH, height: HEIGHT, channels: 3, background: BACKGROUND } })
    .composite([{ input: face, left: (WIDTH - FACE) / 2, top: (HEIGHT - FACE) / 2 }])
    .jpeg({ quality: 85 })
    .toBuffer();
  return frame.toString("base64");
}

/** The camera frame of the face at `url`; null when there is none, it is not on a Yelema host, or it cannot be read (logged). */
export async function botCamera(url: string | null): Promise<string | null> {
  if (!url || !isMailPhotoSource(url)) return null;
  try {
    return await frames.get(url, () => frameOf(url));
  } catch (e) {
    console.error("[recall] camera:", e instanceof Error ? e.message : e);
    return null;
  }
}
