import { test } from "node:test";
import assert from "node:assert/strict";
import { emptiesProject, importedFiles, isFollowUp, ownerFolderOf, projectDeleteText, projectFiles, projectKey, projectTitle } from "./deliverable-views.ts";

const R = "/home/node/Livrables";
const f = (p: string, modified = 0) => ({ name: p.split("/").pop()!, path: `${R}/${p}`, type: "file", modified });

test("one project for the same folder name in two drives", () => {
  assert.equal(projectKey("Charte de communication"), projectKey("charte_de_communication"));
  assert.equal(projectKey("Réseau Académie"), projectKey("reseau academie"));
});

test("a regular follow-up is a folder of dated editions", () => {
  assert.equal(isFollowUp(["veille_251209.pdf", "veille_251210.pdf", "veille_251211.pdf"]), true);
  assert.equal(isFollowUp(["AO du 09-12-2025.pdf", "AO du 10-12-2025.pdf", "AO 2025-12-11.pdf", "notes.pdf"]), true);
  assert.equal(isFollowUp(["devis_v1.pdf", "devis_v2.pdf", "plan.xlsx"]), false);
  assert.equal(isFollowUp(["a_251209.pdf", "b_251210.pdf", "c.pdf", "d.pdf", "e.pdf", "f.pdf", "g.pdf"]), false);
});

test("a project's files: each document once with its older versions, working files and drafts out", () => {
  const rows = projectFiles(
    [
      f("Alma/Charte/charte_v1.pdf", 1),
      f("Alma/Charte/charte_v2.pdf", 5),
      f("Alma/Charte/regles.docx", 3),
      f("Alma/Charte/notes.md", 9),
      f("Alma/Charte/_travail/brouillon.docx", 9),
      f("Alma/Charte/Archivées/charte_v0.pdf", 9),
      f("Alma/Charte/Reçus/brief.pdf", 9),
      f("Alma/Autre/x.pdf", 9),
    ],
    `${R}/Alma/Charte`
  );
  assert.deepEqual(
    rows.map((r) => [r.file.name, r.older.map((o) => o.name)]),
    [
      ["charte_v2.pdf", ["charte_v1.pdf"]],
      ["regles.docx", []],
    ]
  );
});

test("imported files are the attachments and the « Reçus », newest first", () => {
  const rows = importedFiles([f("Pièces jointes/abcdefgh-brief.pdf", 2), f("Victor/Reçus/tarifs.xlsx", 4), f("Victor/Offre/offre.pdf", 9), f("Victor/Reçus/Archivées/old.pdf", 9)]);
  assert.deepEqual(rows.map((r) => r.name), ["tarifs.xlsx", "abcdefgh-brief.pdf"]);
  assert.equal(ownerFolderOf(`${R}/Victor/Reçus/tarifs.xlsx`), "Victor");
  assert.equal(ownerFolderOf(`${R}/Pièces jointes/x.pdf`), "Pièces jointes");
});

test("a folder's name reads as a title", () => {
  assert.equal(projectTitle("Balance-agee"), "Balance agee");
  assert.equal(projectTitle("veille-concurrentielle"), "Veille concurrentielle");
  assert.equal(projectTitle("Suivi des devis"), "Suivi des devis");
});

test("emptying a project: every shown file, on its own instance, must go", () => {
  const shown = [{ agentId: "a", path: "/x/1.pdf" }, { agentId: "a", path: "/x/2.pdf" }];
  assert.equal(emptiesProject(shown, [{ agentId: "a", path: "/x/1.pdf" }]), false);
  assert.equal(emptiesProject(shown, shown), true);
  // the same path on another instance is not the same file
  assert.equal(emptiesProject(shown, [{ agentId: "b", path: "/x/1.pdf" }, { agentId: "a", path: "/x/2.pdf" }]), false);
  assert.equal(emptiesProject([], []), false);
});

test("deleting a project names its Experts and the files that really go, never the folders", () => {
  const t = projectDeleteText("Devis", 5, ["Awa", "Koffi"]);
  assert.match(t, /5 fichiers chez Awa et Koffi/);
  assert.match(t, /Les dossiers et ce que la page ne montre pas restent/);
  assert.match(projectDeleteText("Devis", 1, ["Awa"]), /1 fichier chez Awa,/);
});
