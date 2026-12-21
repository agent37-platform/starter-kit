import assert from "node:assert/strict";
import test from "node:test";
import { chatFailureMessage, BUDGET_EXCEEDED } from "./chat-errors.ts";
import { failureFallback, parseTurnStatus, quotaSentence, zoneLabel } from "./turn-status.ts";

const QUOTA = "⏱️ Le quota d'utilisation est atteint sur tous les comptes. Il se libère vers 14:30. Je reprends dès que possible.";
const GENERIC = "Votre expert n’a pas pu répondre. Réessayez dans un instant.";

test("response.status : les trois états du contrat, message tel quel", () => {
  assert.deepEqual(parseTurnStatus({ response_id: "r1", kind: "rate_limit", message: QUOTA, resets_at: "2026-11-09T14:30:00Z" }), {
    kind: "rate_limit",
    message: QUOTA,
    resetsAt: "2026-11-09T14:30:00Z",
  });
  assert.deepEqual(parseTurnStatus({ kind: "retry", message: "Les serveurs sont surchargés… Je réessaie dans 20 s.", resets_at: null }), {
    kind: "retry",
    message: "Les serveurs sont surchargés… Je réessaie dans 20 s.",
    resetsAt: null,
  });
  assert.equal(parseTurnStatus({ kind: "waiting", message: "Toujours en cours… votre expert n'a encore rien renvoyé." })?.kind, "waiting");
});

test("response.status : un état inconnu ou sans phrase n'affiche rien", () => {
  assert.equal(parseTurnStatus({ kind: "autre", message: "x" }), null);
  assert.equal(parseTurnStatus({ kind: "waiting", message: "  " }), null);
  assert.equal(parseTurnStatus({ kind: "waiting" }), null);
  assert.equal(parseTurnStatus(null), null);
  assert.equal(parseTurnStatus("waiting"), null);
});

test("response.failed après un quota atteint : la phrase du quota, pas la phrase générique", () => {
  const last = parseTurnStatus({ kind: "rate_limit", message: QUOTA, resets_at: null });
  assert.equal(chatFailureMessage("RateLimitError: 429", failureFallback(last, GENERIC)), QUOTA);
  assert.equal(chatFailureMessage(undefined, failureFallback(last, GENERIC)), QUOTA);
});

test("response.failed après un autre état, ou une cause connue : inchangé", () => {
  assert.equal(failureFallback(parseTurnStatus({ kind: "retry", message: "Je réessaie dans 5 s." }), GENERIC), GENERIC);
  assert.equal(failureFallback(null, GENERIC), GENERIC);
  const last = parseTurnStatus({ kind: "rate_limit", message: QUOTA });
  assert.equal(chatFailureMessage("Budget has been exceeded! Current cost: 200.1", failureFallback(last, GENERIC)), BUDGET_EXCEEDED);
});

test("quota : le jour et le fuseau du créneau sont dits (Leslie, 05/12)", () => {
  const now = Date.parse("2026-12-05T08:49:00Z");
  assert.equal(
    quotaSentence("2026-12-05T10:59:00Z", now, "Africa/Abidjan"),
    "⏱️ Votre modèle d’IA a atteint sa limite d’utilisation pour le moment. Il sera de nouveau disponible aujourd’hui à 10 h 59 (heure d’Abidjan), dans 2 h 10. Je reprends dès que possible."
  );
  assert.match(quotaSentence("2026-12-06T06:00:00Z", now, "Africa/Abidjan")!, /demain à 6 h 00 \(heure d’Abidjan\), dans 21 h 11/);
  assert.match(quotaSentence("2026-12-07T09:00:00Z", now, "Europe/Paris")!, /lundi 7 décembre à 10 h 00 \(heure de Paris\)/);
  assert.match(quotaSentence("2026-12-05T09:10:00Z", now, "Africa/Abidjan")!, /dans 21 min/);
  assert.equal(quotaSentence("2026-12-05T08:00:00Z", now, "Africa/Abidjan"), null);
  assert.equal(zoneLabel("UTC"), "heure de votre appareil");
  assert.equal(zoneLabel("America/New_York"), "heure de New York");
});
