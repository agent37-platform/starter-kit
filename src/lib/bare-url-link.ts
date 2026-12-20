import { knownLinkLabel } from "./mail-format.ts";

/**
 * A long bare address as a markdown link: what it opens (« Ouvrir dans Gmail »), else its site's name. The label is
 * read off the address as the browser parses it, and markdown gets that same address: a `\` would be re-encoded and
 * an `&` read as an entity, leading to another site than the one named.
 */
export function bareUrlLink(url: string, host: string): string {
  let href = url;
  try {
    const u = new URL(url);
    href = u.href;
    host = u.hostname;
  } catch {
    // Not an address the browser opens either: its text stays its label.
  }
  return `[${knownLinkLabel(href) ?? host.replace(/^www\./, "")}](${href.replace(/[\\&]/g, "\\$&")})`;
}
