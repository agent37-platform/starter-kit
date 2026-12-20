// A bare address turned into a link, read through the chat's real rendering chain: its label names the address the
// browser opens, never another one.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { defaultRehypePlugins } from "streamdown";
import { unified, type Pluggable } from "unified";

import { bareUrlLink } from "./bare-url-link.ts";
import { knownLinkLabel } from "./mail-format.ts";
import { externalImagesAsLinks, strictSchema, type SanitizeSchema } from "./markdown-safety.ts";

interface El { type: string; tagName?: string; properties?: Record<string, unknown>; children?: El[]; value?: string }

const [sanitize, schema] = defaultRehypePlugins.sanitize as [Pluggable, SanitizeSchema];
const chain = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkRehype, { allowDangerousHtml: true })
  .use([defaultRehypePlugins.raw, [sanitize, strictSchema(schema)], externalImagesAsLinks, defaultRehypePlugins.harden] as Pluggable[]);
const link = (md: string): { href: string; text: string } => {
  let found: El | undefined;
  const walk = (n: El) => {
    if (n.tagName === "a") found ??= n;
    n.children?.forEach(walk);
  };
  walk(chain.runSync(chain.parse(md)) as El);
  assert.ok(found, md);
  return { href: String(found.properties?.href), text: (found.children ?? []).map((c) => c.value ?? "").join("") };
};
const host = (url: string) => /^https?:\/\/([^\s/)<>\]]+)/.exec(url)![1];

describe("bareUrlLink", () => {
  it("names what a known address opens, and links to it", () => {
    const url = "https://mail.google.com/mail/u/0/#drafts?compose=CllgCJZbQwXk";
    assert.deepEqual(link(bareUrlLink(url, host(url))), { href: url, text: "Ouvrir dans Gmail" });
    const sheet = "https://docs.google.com/spreadsheets/d/144i/edit?usp=sharing&ouid=1077#gid=0";
    assert.deepEqual(link(bareUrlLink(sheet, host(sheet))), { href: sheet, text: "Ouvrir le tableur" });
  });

  it("never names Gmail or a published page for an address markdown would read as another site", () => {
    for (const url of [
      "https://mail.google.com\\@evil.example/mail/u/0/#drafts?compose=abcdef",
      "https://evil.example&sol;.github.io/tableau-de-bord-bydci/index",
      "https://evil.example&#x2F;x.github.io/tableau-de-bord-bydci/index",
    ]) {
      const { href, text } = link(bareUrlLink(url, host(url)));
      if (knownLinkLabel(url)) assert.equal(knownLinkLabel(href), text, `${url} -> ${href}`);
      assert.ok(!/mail\.google\.com|github\.io/.test(text) || knownLinkLabel(href), `${url} -> ${href} « ${text} »`);
    }
  });

  it("labels an unknown site by the host the browser opens", () => {
    const url = "https://evil.example\\@mail.google.com/mail/u/0/#drafts?compose=abcdef";
    assert.deepEqual(link(bareUrlLink(url, host(url))), { href: "https://evil.example/@mail.google.com/mail/u/0/#drafts?compose=abcdef", text: "evil.example" });
  });
});
