import assert from "node:assert/strict";
import { test } from "node:test";

import { ACTIONS, NEVER_ALONE, autonomyOf, choicesFor, defaultAutonomy, isSecurityBody, parseSecurity, setAll, setCell, setSenderExpert } from "./security.ts";

test("23 actions, reading alone, sending asks, the sensitive never by default", () => {
  assert.equal(ACTIONS.length, 23);
  assert.equal(defaultAutonomy("web_search"), "auto");
  assert.equal(defaultAutonomy("draft"), "auto");
  assert.equal(defaultAutonomy("mail_send"), "accord");
  assert.equal(defaultAutonomy("pay"), "jamais");
});

test("the settings are read field by field, unknown values dropped", () => {
  const s = parseSecurity({
    autonomy: { kouassi: { mail_send: "auto", pay: "maybe", nope: "auto" }, "../x": { web_search: "jamais" } },
    senders: [
      { address: "Commercial@Unifood.ci", provider: "outlook", enabled: true, experts: ["kouassi", "awa", "kouassi", "../x"] },
      { address: "pas une adresse" },
    ],
    dailyCap: 9999,
  });
  assert.deepEqual(s.autonomy, { kouassi: { mail_send: "auto" } });
  assert.deepEqual(s.senders, [{ address: "Commercial@Unifood.ci", provider: "outlook", enabled: true, experts: ["kouassi", "awa"] }]);
  assert.equal(s.dailyCap, 500);
  assert.equal(parseSecurity(null).dailyCap, 50);
  // An address with an international domain comes back as the back office keeps it.
  assert.equal(parseSecurity({ senders: [{ address: "équipe@société.ci" }] }).senders[0]?.address, "équipe@société.ci");
});

test("a partial body is refused, and « tout » keeps the Experts not on screen", () => {
  assert.equal(isSecurityBody({}), false);
  assert.equal(isSecurityBody({ autonomy: {}, senders: [], dailyCap: 50 }), true);
  const s = setAll(parseSecurity({ autonomy: { mamadou: { pay: "jamais" } } }), ["awa"], "accord");
  assert.equal(s.autonomy.mamadou.pay, "jamais");
  assert.equal(s.autonomy.awa.pay, "accord");
});

test("a cell, everyone at once, and an address shared by several Experts", () => {
  let s = parseSecurity({ senders: [{ address: "a@b.ci", enabled: true }] });
  assert.equal(autonomyOf(s, "awa", "pay"), "jamais");
  s = setCell(s, "awa", "pay", "accord");
  assert.equal(autonomyOf(s, "awa", "pay"), "accord");
  s = setAll(s, ["awa", "kouassi"], "accord");
  assert.equal(autonomyOf(s, "kouassi", "web_search"), "accord");
  s = setSenderExpert(s, "a@b.ci", "awa", true);
  s = setSenderExpert(s, "a@b.ci", "kouassi", true);
  assert.deepEqual(s.senders[0].experts, ["awa", "kouassi"]);
  s = setSenderExpert(s, "a@b.ci", "awa", false);
  assert.deepEqual(s.senders[0].experts, ["kouassi"]);
});

test("paying, deleting or changing an access is never « Autonome »", () => {
  assert.equal(NEVER_ALONE.size, 4);
  assert.deepEqual(choicesFor("pay"), ["accord", "jamais"]);
  assert.equal(choicesFor("mail_send").length, 3);
  let s = parseSecurity({ autonomy: { awa: { pay: "auto", file_delete: "auto" } } });
  assert.equal(autonomyOf(s, "awa", "pay"), "jamais");
  s = setCell(s, "awa", "pay", "auto");
  assert.equal(autonomyOf(s, "awa", "pay"), "jamais");
  s = setAll(s, ["awa"], "auto");
  assert.equal(autonomyOf(s, "awa", "pay"), "accord");
  assert.equal(autonomyOf(s, "awa", "mail_send"), "auto");
});
