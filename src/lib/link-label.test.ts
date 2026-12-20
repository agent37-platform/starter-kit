// What a bare link reads as, in the chat and in a mail: what it opens, never the bare address (BYD, 14/12 :
// « mail.google.com » alone did not say it was the draft to send).
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { knownLinkLabel, linkLabel } from "./mail-format.ts";

describe("knownLinkLabel", () => {
  it("names a Gmail draft, an Outlook mail and a published page", () => {
    assert.equal(knownLinkLabel("https://mail.google.com/mail/u/0/#drafts?compose=CllgCJZbQwXk"), "Ouvrir dans Gmail");
    assert.equal(knownLinkLabel("https://outlook.office.com/mail/drafts/id/AAQkAGI2"), "Ouvrir dans Outlook");
    assert.equal(knownLinkLabel("https://outlook.live.com/mail/0/inbox"), "Ouvrir dans Outlook");
    assert.equal(knownLinkLabel("https://leslita06.github.io/tableau-de-bord-bydci/"), "Ouvrir la page");
  });
  it("keeps the Google file names", () => {
    assert.equal(knownLinkLabel("https://docs.google.com/spreadsheets/d/144i/edit"), "Ouvrir le tableur");
    assert.equal(knownLinkLabel("https://drive.google.com/drive/folders/1hm"), "Ouvrir le dossier");
  });
  it("says nothing for an unknown site or a broken address", () => {
    assert.equal(knownLinkLabel("https://exemple.ci/page/longue"), null);
    assert.equal(knownLinkLabel("pas une adresse"), null);
  });
});

describe("linkLabel", () => {
  it("falls back to the site and a short path", () => {
    assert.equal(linkLabel("https://www.exemple.ci/offres"), "exemple.ci/offres");
    assert.equal(linkLabel("https://mail.google.com/mail/u/0/#inbox"), "Ouvrir dans Gmail");
  });
});
