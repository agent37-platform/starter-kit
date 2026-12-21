import assert from "node:assert/strict";
import JSZip from "jszip";
import { describe, it } from "node:test";
import type { MemoryItem } from "./memory.ts";
import { columnOf, fileText, MAX_OFFICE_INFLATED_BYTES, memoryErrorText, officeTooLarge, parseSites, relTargets, sameDocument, sameSite, sheetRows, siteKey, slideOrder, unxml } from "./memory-input.ts";

const item = (p: Partial<MemoryItem>): MemoryItem => ({
  id: "mem_1", title: "x", kind: "website", description: null, note: null, fileName: null, unit: null, active: true,
  status: "synced", error: null, sentAt: null, canEdit: true, ...p,
});

describe("plusieurs sites d'un coup (Leslie, 02/12)", () => {
  it("lit une liste collée, séparée par lignes, virgules, points-virgules ou espaces", () => {
    assert.deepEqual(parseSites("unifood.ci\nhttps://www.cfao.com/fr/, sacri.ci; exemple@mail.com bonjour https://jeko.africa/a?b=1."), [
      "https://unifood.ci", "https://www.cfao.com/fr", "https://sacri.ci", "https://jeko.africa/a?b=1",
    ]);
  });
  it("une même adresse écrite deux fois n'est gardée qu'une fois", () => {
    assert.deepEqual(parseSites("unifood.ci https://www.unifood.ci/ HTTPS://UNIFOOD.CI"), ["https://unifood.ci"]);
    assert.equal(siteKey("https://www.Unifood.ci/contact/"), "unifood.ci/contact");
  });
  it("ce qui vient d'une cellule Excel (texte et liens) est lu pareil", () => {
    assert.deepEqual(parseSites(" Site   https://orange.ci   Nom  mtn.ci "), ["https://orange.ci", "https://mtn.ci"]);
  });
});

describe("doublons dans la mémoire", () => {
  const items = [item({ url: "https://www.unifood.ci/" }), item({ id: "mem_2", kind: "document", title: "Catalogue 2026", fileName: "Catalogue-2026.pdf" })];
  it("le même lien, écrit autrement, est reconnu", () => {
    assert.equal(sameSite(items, "unifood.ci")?.id, "mem_1");
    assert.equal(sameSite(items, "unifood.ci/contact"), undefined);
  });
  it("le même document, par son nom de fichier", () => {
    assert.equal(sameDocument(items, "catalogue-2026.pdf")?.id, "mem_2");
    assert.equal(sameDocument(items, "Catalogue-2025.pdf"), undefined);
  });
});

describe("erreurs en français", () => {
  it("traduit les lignes brutes du back-office", () => {
    assert.match(memoryErrorText("Honcho POST /messages → HTTP 402 : {\"detail\":\"Insufficient credits\"}") ?? "", /à court de crédit/);
    assert.match(memoryErrorText("Site injoignable : Headers Overflow Error") ?? "", /page précise du site/);
    assert.match(memoryErrorText("fetch failed: ETIMEDOUT") ?? "", /ne répond pas/);
    assert.match(memoryErrorText("Request failed with status code 500") ?? "", /Réessayez plus tard/);
    assert.match(memoryErrorText("Something odd happened in the request") ?? "", /L’envoi n’a pas abouti/);
  });
  it("un texte déjà en français reste tel quel", () => {
    assert.equal(memoryErrorText("Le fichier est vide."), "Le fichier est vide.");
    assert.equal(memoryErrorText(null), null);
  });
});

describe("Office documents read in the browser", () => {
  it("puts each Excel cell at its column, empty ones kept", () => {
    const xml = `<row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>Mil</t></is></c><c r="B2"><v>x</v></c><c r="C2"><v>900</v></c></row>`;
    assert.deepEqual(sheetRows(xml, ["Produit", "Prix"]), [["Produit", "", "Prix"], ["Mil", "x", "900"]]);
    assert.equal(columnOf("AB12"), 27);
  });
  it("orders the slides as the presentation does and resolves relations", () => {
    const pres = `<p:sldIdLst><p:sldId id="257" r:id="rId3"/><p:sldId id="256" r:id="rId2"/></p:sldIdLst>`;
    const rels = `<Relationship Id="rId2" Target="slides/slide1.xml"/><Relationship Id="rId3" Target="slides/slide2.xml"/>`;
    assert.deepEqual(slideOrder(pres, rels), ["ppt/slides/slide2.xml", "ppt/slides/slide1.xml"]);
    const slideRels = `<Relationship Id="rId2" Target="../notesSlides/notesSlide1.xml"/>`;
    assert.equal(relTargets(slideRels, "ppt/slides").get("rId2"), "ppt/notesSlides/notesSlide1.xml");
  });
  it("decodes hexadecimal entities", () => {
    assert.equal(unxml("caf&#xE9; &amp; th&#233;"), "café & thé");
  });
  it("refuses a zip whose declared inflated total is too large, before JSZip opens it", async () => {
    const data = await new JSZip().file("xl/worksheets/sheet1.xml", "<row/>").generateAsync({ type: "arraybuffer", compression: "DEFLATE" });
    assert.equal(officeTooLarge(data), null);
    const view = new DataView(data);
    for (let i = 0; i + 4 <= view.byteLength; i++) if (view.getUint32(i, true) === 0x02014b50) view.setUint32(i + 24, MAX_OFFICE_INFLATED_BYTES + 1, true);
    assert.match(officeTooLarge(data) ?? "", /trop lourd/);
    await assert.rejects(fileText(new File([data], "sites.xlsx")), /trop lourd/);
  });
});
