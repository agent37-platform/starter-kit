// Leslie, 12/12 : « Ouvrir la charte graphique Ring Africa (PDF) [blocked] ». Streamdown blocks every link whose address
// is neither a web page nor a path of this site, and writes « [blocked] » after its text. An Expert sometimes points
// at its file another way (« Livrables/Charte.pdf », « /tmp/charte.pdf », « sandbox:/… », « file:… »). What runs
// last, after the drive links are made: a path inside Livrables becomes a drive path (linked by the caller), any
// other address that would be blocked keeps its text alone. Pure: tested.

const LINK = /\[([^\]\n]*)\]\(<?([^)>\s]+)>?\)/g;
const OPEN = /^(?:https?:\/\/|\/(?!\/)|#|mailto:|tel:)/i;
const INSTANCE = /^\/(?:home|tmp|mnt|root|opt|var|data|workspace)\//;

/** `content` with no link Streamdown would block: `drive(path)` makes the link of a file inside Livrables. */
export function unblockLinks(content: string, drive: (path: string) => string | null): string {
  return content.replace(LINK, (m, label: string, href: string, at: number) => {
    // A path of the instance (« /home/node/… », « /tmp/… ») reads as a page of this site and leads nowhere.
    if (OPEN.test(href) && !INSTANCE.test(href)) return m;
    if (at > 0 && content[at - 1] === "!") return m; // a picture: handled elsewhere
    let path = href.replace(/^(?:file|sandbox):\/*/i, "/");
    try {
      path = decodeURIComponent(path);
    } catch {
      /* kept as written */
    }
    const inside = /(?:^|\/)Livrables\/(.+)$/.exec(path);
    const to = inside ? drive(`~/Livrables/${inside[1]}`) : null;
    return to ? `[${label}](${to})` : label;
  });
}
