export const TINTED_ICONS = ["calendar", "clock", "users", "pin", "decisions-c", "actions-c", "questions-c", "qui", "quand"] as const;
const PLAIN_ICONS = ["essentiel", "decisions", "actions", "questions", "attribuer"] as const;

export type TintedIcon = (typeof TINTED_ICONS)[number];
export type EmailIcon = TintedIcon | (typeof PLAIN_ICONS)[number];

export const EMAIL_ASSETS_PATH = "/meetings/email";
export const ICON_ROUTE_PATH = "/api/meetings/icons";

export const isTintedIcon = (name: string): name is TintedIcon => (TINTED_ICONS as readonly string[]).includes(name);

export function iconUrl(origin: string, name: EmailIcon, color: string): string {
  return isTintedIcon(name) ? `${origin}${ICON_ROUTE_PATH}/${name}.png?c=${color.replace(/^#/, "")}` : `${origin}${EMAIL_ASSETS_PATH}/${name}.png`;
}

export const yelemaMarkUrl = (origin: string): string => `${origin}${EMAIL_ASSETS_PATH}/yelema.png`;

// The Expert's face in a compte rendu (Leslie, 07/12: « pourquoi l'avatar de l'expert n'apparait pas bien »): the
// catalogue's « avatar.png » is WebP inside, and a face the client chose may be WebP too, so several mail apps showed
// a broken image. Our route fetches the face and sends a real PNG, or the initials when it cannot be read.
export const PHOTO_ROUTE_PATH = "/api/meetings/photo";
const PHOTO_HOST = /^(?:[a-z0-9-]+\.)*yelema\.ai$/i;

/** True for a face this route may fetch: https, on a Yelema host (never an open relay). */
export function isMailPhotoSource(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && PHOTO_HOST.test(u.hostname) && !u.username && !u.password;
  } catch {
    return false;
  }
}

/** Whether the photo route fetches the face: a Yelema host, and already cached or within the rate (asked last). */
export function mayFetchFace(source: string, cached: (s: string) => boolean, withinRate: () => boolean): boolean {
  return isMailPhotoSource(source) && (cached(source) || withinRate());
}

/** The face as the mail shows it: through our PNG route when we may fetch it, else as given. */
export function mailPhotoUrl(origin: string, photo: string, initials: string, color: string): string {
  if (!isMailPhotoSource(photo)) return photo;
  const q = new URLSearchParams({ u: photo, n: initials.slice(0, 3), c: color.replace(/^#/, "") });
  return `${origin}${PHOTO_ROUTE_PATH}/visage.png?${q}`;
}
