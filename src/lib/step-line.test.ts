import assert from "node:assert/strict";
import test from "node:test";
import { stepLine } from "./step-line.ts";

test("la ligne d'avancement devient une barre d'étapes, barre de caractères comprise (Leslie, 05/12)", () => {
  const a = stepLine("▓▓▓▓▓░░ Étape 5 sur 7. L'onboarding reprend là où on s'était arrêtés le 4/12.\n\nSuite.");
  assert.equal(a?.current, 5);
  assert.equal(a?.total, 7);
  assert.equal(a?.title, "");
  assert.match(a!.rest, /^L'onboarding reprend/);
  const b = stepLine("Étape 2 sur 6 : Vous et votre rôle\n\nVoici ce que j'ai trouvé.");
  assert.deepEqual([b?.current, b?.total, b?.title, b?.rest], [2, 6, "Vous et votre rôle", "Voici ce que j'ai trouvé."]);
  assert.equal(stepLine("**Étape 3 sur 6 ▰▰▰▱▱▱ Votre temps**\nTexte")?.title, "Votre temps");
});

test("une étape citée au milieu d'une phrase reste du texte", () => {
  assert.equal(stepLine("Nous en sommes à l'étape 2 sur 6."), null);
  assert.equal(stepLine("Étape 9 sur 6 : x"), null);
  assert.equal(stepLine(""), null);
});
