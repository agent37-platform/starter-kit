import assert from "node:assert/strict";
import { test } from "node:test";
import { answeredPicks, choiceAnswer, replySegments } from "./chat-cards.ts";

const CHOIX = '```yelema-choix\n{"questions":[{"question":"Comment je travaille ?","options":["Par lots","Un test à la fois","Tout d’un coup"],"conseil":0},{"question":"Où j’écris ?","options":["Dans votre tableau","Dans une copie"]}],"valider":"Valider et lancer"}\n```';

test("a connect card between two paragraphs", () => {
  const s = replySegments("Je n’ai pas accès à Google Sheets.\n\n```yelema-connecter\ngooglesheets\n```\n\nConnectez-le et je reprends.");
  assert.deepEqual(s.map((x) => x.kind), ["text", "card", "text"]);
  assert.deepEqual(s[1], { kind: "card", card: { kind: "connect", slug: "googlesheets" } });
});

test("a choice card, its answer and its reading back", () => {
  const [, c] = replySegments(`Trois choix :\n\n${CHOIX}`);
  assert.equal(c.kind, "card");
  if (c.kind !== "card" || c.card.kind !== "choice") throw new Error("pas de carte");
  assert.equal(c.card.submit, "Valider et lancer");
  assert.equal(c.card.questions.length, 2);
  const answer = choiceAnswer(c.card.questions, [1, 0]);
  assert.equal(answer, "Mes choix :\n- Comment je travaille ? Un test à la fois\n- Où j’écris ? Dans votre tableau");
  assert.deepEqual(answeredPicks(c.card.questions, answer), [1, 0]);
  assert.equal(answeredPicks(c.card.questions, "autre chose"), null);
});

test("malformed or unfinished blocks never show raw", () => {
  assert.deepEqual(replySegments("Voici.\n```yelema-choix\n{pas du json}\n```\n"), [{ kind: "text", text: "Voici.\n" }]);
  assert.deepEqual(replySegments("Voici.\n```yelema-choix\n{\"questions\": [{\"quest"), [{ kind: "text", text: "Voici.\n" }]);
  assert.deepEqual(replySegments("```yelema-connecter\nGoogle Sheets!!\n```"), []);
  assert.deepEqual(replySegments("Rien de spécial."), [{ kind: "text", text: "Rien de spécial." }]);
});

test("an evolution card holds the request's id", () => {
  const s = replySegments("Maquette et code prêts.\n\n```yelema-evolution\ncommandes-filtres\n```\n");
  assert.deepEqual(s[1], { kind: "card", card: { kind: "evolution", id: "commandes-filtres" } });
  assert.deepEqual(replySegments("```yelema-evolution\n../secret\n```"), []);
});

test("the advised option, written as the packs write it (its words) or as an index", () => {
  const block = (conseil: string) => `\`\`\`yelema-choix\n{"questions":[{"question":"Comment ?","options":["Par lots","Tout d’un coup"],"conseil":${conseil}}]}\n\`\`\``;
  const advised = (conseil: string) => {
    const [c] = replySegments(block(conseil));
    if (c.kind !== "card" || c.card.kind !== "choice") throw new Error("pas de carte");
    return c.card.questions[0].advised;
  };
  assert.equal(advised('"Tout d’un coup"'), 1);
  assert.equal(advised("1"), 1);
  assert.equal(advised('"Autre chose"'), 0);
});
