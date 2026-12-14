import assert from "node:assert/strict";
import { test } from "node:test";
import { activeMailboxes, parseMailIndexBody, showMailIndex } from "./mail-index.ts";
import type { IntegrationConnection } from "./types.ts";

const conn = (toolkitSlug: string, status = "ACTIVE", isDisabled = false): IntegrationConnection => ({ id: toolkitSlug, status, toolkitSlug, updatedAt: 0, isDisabled });

test("seules les boîtes Gmail/Outlook actives comptent", () => {
  assert.equal(activeMailboxes([conn("gmail"), conn("OUTLOOK"), conn("slack"), conn("gmail", "EXPIRED"), conn("outlook", "ACTIVE", true)]), 2);
  assert.equal(activeMailboxes([]), 0);
});

test("l'interrupteur se montre avec une boîte connectée sur son propre espace", () => {
  const v = { enabled: true, mailboxes: 1, available: true };
  assert.equal(showMailIndex(v, 1), true);
  assert.equal(showMailIndex(v, 0), false, "aucune boîte active dans la liste");
  assert.equal(showMailIndex({ ...v, available: false }, 1), false, "siège d'équipe ou d'entreprise");
  assert.equal(showMailIndex(null, 1), false, "réponse du back-office absente");
});

test("le corps de la requête n'accepte qu'un booléen", () => {
  assert.deepEqual(parseMailIndexBody({ enabled: false }), { enabled: false });
  for (const body of [{}, { enabled: "false" }, { enabled: 1 }, { enabled: null }]) assert.equal(parseMailIndexBody(body), null);
});
