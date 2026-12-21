import assert from "node:assert/strict";
import { test } from "node:test";
import { afterFailedRead, isMissingFolder, loadErrorMessage } from "./drive-load.ts";
import type { FileListResponse } from "./types.ts";

class HttpError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}
const notFound = new HttpError("Introuvable", 404);
const down = new HttpError("L’instance est arrêtée.", 503);
const listing = (path: string): FileListResponse => ({ path, parentPath: "~/Livrables", entries: [], truncated: false });
const never = () => Promise.reject(new Error("pas d'autre lecture attendue"));

test("isMissingFolder / loadErrorMessage : unknown rétréci sans cast", () => {
  assert.equal(isMissingFolder(notFound), true);
  assert.equal(isMissingFolder(down), false);
  assert.equal(isMissingFolder({ status: "404" }), false);
  assert.equal(isMissingFolder("404"), false);
  assert.equal(isMissingFolder(null), false);
  assert.equal(loadErrorMessage(down), "L’instance est arrêtée.");
  assert.equal(loadErrorMessage("boom"), "Ce dossier n’a pas pu être ouvert.");
  assert.equal(loadErrorMessage(new Error("")), "Ce dossier n’a pas pu être ouvert.");
});

test("dossier d'un Expert absent : son orthographe sans accent, sinon un dossier vide, jamais tout le drive", async () => {
  const found = await afterFailedRead(notFound, { target: "~/Livrables/Djénéba", mode: "home" }, async (p) => listing(p));
  assert.deepEqual(found, { kind: "show", res: listing("~/Livrables/Djeneba") });
  const empty = await afterFailedRead(notFound, { target: "~/Livrables/Djénéba", mode: "home" }, () => Promise.reject(notFound));
  assert.deepEqual(empty, { kind: "show", res: { path: "~/Livrables/Djénéba", parentPath: null, entries: [], truncated: false } });
  const plain = await afterFailedRead(notFound, { target: "~/Livrables/Awa", mode: "home" }, never);
  assert.equal(plain.kind, "show");
});

test("tout autre échec est une erreur, et Réessayer refait la lecture dans le mode qui a échoué", async () => {
  const home = { target: "~/Livrables/Djénéba", mode: "home" } as const;
  assert.deepEqual(await afterFailedRead(down, home, never), { kind: "error", message: "L’instance est arrêtée.", retry: home });
  assert.deepEqual(await afterFailedRead(notFound, home, () => Promise.reject(down)), { kind: "error", message: "L’instance est arrêtée.", retry: home });
  const plainOpen = { target: "~/Livrables/Factures", mode: false } as const;
  assert.deepEqual(await afterFailedRead(down, plainOpen, never), { kind: "error", message: "L’instance est arrêtée.", retry: plainOpen });
  assert.deepEqual(await afterFailedRead(notFound, plainOpen, never), { kind: "error", message: "Introuvable", retry: plainOpen });
});

test("mode racine : un dossier illisible ouvre la racine ; la racine elle-même en erreur", async () => {
  assert.deepEqual(await afterFailedRead(down, { target: "~/Livrables/X", mode: true }, never), { kind: "root" });
  assert.deepEqual(await afterFailedRead(down, { mode: true }, never), { kind: "error", message: "L’instance est arrêtée.", retry: { mode: true } });
});
