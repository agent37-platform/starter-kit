import assert from "node:assert/strict";
import { test } from "node:test";
import { companyBoxes, boxLine, failReason, filterMails, firstName, hasRoutineReads, isCompanyInbox, mailStatus, routineName, FAIL_REASON_FALLBACK } from "./mail-rows.ts";
import { companyInboxRefusal, parseCompanyInboxInput, COMPANY_INBOX_UNAVAILABLE_CODE, COMPANY_INBOX_UNAVAILABLE_TEXT } from "./mail.ts";
import type { MailSummary } from "./mail.ts";
import type { IntegrationConnection } from "./types.ts";

const mail = (over: Partial<MailSummary>): MailSummary => ({
  id: "m", threadId: "t", from: "a@b.ci", to: ["c@d.ci"], subject: "S", preview: "P", at: "2026-12-14T08:00:00Z", labels: [], attachments: 0, ...over,
});

test("status: explicit first, else sent from labels, else none for a received mail", () => {
  assert.equal(mailStatus(mail({ status: "draft", labels: ["sent"] })), "draft");
  assert.equal(mailStatus(mail({ labels: ["sent"] })), "sent");
  assert.equal(mailStatus(mail({ labels: ["inbox"] })), null);
  assert.equal(mailStatus(mail({ status: "failed" })), "failed");
});

test("fail reason: only for a mail that did not leave, with a fallback", () => {
  assert.equal(failReason(mail({ status: "failed", failReason: "Le format du mail a été refusé." })), "Le format du mail a été refusé.");
  assert.equal(failReason(mail({ status: "failed", failReason: "  " })), FAIL_REASON_FALLBACK);
  assert.equal(failReason(mail({ status: "sent", failReason: "x" })), null);
  assert.equal(failReason(mail({ labels: ["inbox"] })), null);
});

test("filters: tabs, routine reads and a routine chip", () => {
  const r1 = { id: "r1", name: "Récap du matin" };
  const list = [
    mail({ id: "1", labels: ["sent"], routine: r1 }),
    mail({ id: "2", status: "draft" }),
    mail({ id: "3", labels: ["inbox"], readByRoutine: true, routine: r1 }),
    mail({ id: "4", labels: ["inbox"] }),
    mail({ id: "5", status: "failed", routine: { id: "r2", name: "Relances" } }),
  ];
  const ids = (xs: MailSummary[]) => xs.map((m) => m.id).join("");
  assert.equal(ids(filterMails(list, "all")), "12345");
  assert.equal(ids(filterMails(list, "sent")), "125");
  assert.equal(ids(filterMails(list, "received")), "34");
  assert.equal(ids(filterMails(list, "routines")), "3");
  assert.equal(ids(filterMails(list, "all", "r1")), "13");
  assert.equal(ids(filterMails(list, "sent", "r1")), "1");
  assert.equal(routineName(list, "r2"), "Relances");
  assert.equal(routineName(list, "rx"), null);
  assert.equal(hasRoutineReads(list), true);
  assert.equal(hasRoutineReads([mail({})]), false);
});

const conn = (over: Partial<IntegrationConnection>): IntegrationConnection => ({ id: "ca_x", status: "ACTIVE", toolkitSlug: "gmail", ...over });

test("company boxes: working Gmail and Outlook accounts with an address, once each", () => {
  const boxes = companyBoxes([
    conn({ id: "ca_1", email: "Marketing@unifood.ci", addedBy: { email: "aicha@unifood.ci", name: "Aïcha Diabaté" } }),
    conn({ id: "ca_2", email: "marketing@unifood.ci" }),
    conn({ id: "ca_3", toolkitSlug: "outlook", email: "direction@unifood.ci", addedBy: { email: "serge@unifood.ci", name: null } }),
    conn({ id: "ca_4", status: "EXPIRED", email: "old@unifood.ci" }),
    conn({ id: "ca_5", toolkitSlug: "notion", email: "n@unifood.ci" }),
    conn({ id: "ca_6", email: null }),
  ]);
  assert.deepEqual(boxes, [
    { id: "ca_1", provider: "gmail", address: "marketing@unifood.ci", by: "Aïcha" },
    { id: "ca_3", provider: "outlook", address: "direction@unifood.ci", by: "serge" },
  ]);
  assert.equal(boxLine(boxes[0]), "Gmail · branchée par Aïcha");
  assert.equal(boxLine({ provider: "outlook", by: null }), "Outlook");
  assert.equal(firstName(null), null);
  assert.equal(isCompanyInbox({ kind: "company" }), true);
  assert.equal(isCompanyInbox({}), false);
});

test("company inbox request and refusals", () => {
  assert.deepEqual(parseCompanyInboxInput({ expert: "fatima", agentId: "inst_1", connectedAccountId: "ca_1" }), { expert: "fatima", agentId: "inst_1", connectedAccountId: "ca_1", kind: "company" });
  assert.equal(parseCompanyInboxInput({ expert: "fatima", agentId: "inst_1", connectedAccountId: "../x" }), null);
  assert.equal(parseCompanyInboxInput({ expert: "fatima", agentId: "inst_1", connectedAccountId: "ca_1", kind: "yelema" }), null);
  assert.equal(parseCompanyInboxInput({ expert: "fatima", connectedAccountId: "ca_1" }), null);
  for (const [status, code] of [[404, "error"], [404, "not_found"], [405, "error"], [501, "unavailable"]] as const) {
    assert.deepEqual(companyInboxRefusal(status, code, "x"), { status: 501, code: COMPANY_INBOX_UNAVAILABLE_CODE, message: COMPANY_INBOX_UNAVAILABLE_TEXT });
  }
  assert.equal(companyInboxRefusal(404, "account_not_found", "Ce compte n’existe plus.").message, "Ce compte n’existe plus.");
  assert.equal(companyInboxRefusal(502, "unavailable", "x").status, 503);
});

test("row words: who and when", async () => {
  const { rowPerson, shortWhen, personName } = await import("./mail-rows.ts");
  assert.equal(personName("Koffi Yao <koffi@exemple.ci>"), "Koffi Yao");
  assert.equal(personName("koffi@exemple.ci"), "koffi@exemple.ci");
  assert.equal(rowPerson(mail({ labels: ["sent"], to: ["Prosuma <achats@prosuma.ci>", "x@y.ci"] })), "Prosuma +1");
  assert.equal(rowPerson(mail({ from: "Aïcha Koné <aicha@unifood.ci>", labels: ["inbox"] })), "Aïcha Koné");
  const now = new Date(2026, 11, 14, 10, 0);
  assert.equal(shortWhen(new Date(2026, 11, 14, 8, 42).toISOString(), now), "08:42");
  assert.equal(shortWhen(new Date(2026, 11, 13, 18, 0).toISOString(), now), "Hier");
  assert.equal(shortWhen(new Date(2026, 11, 11, 9, 0).toISOString(), now), "Ven.");
  assert.equal(shortWhen(new Date(2026, 11, 3, 9, 0).toISOString(), now), "3 déc.");
  assert.equal(shortWhen(new Date(2025, 11, 3, 9, 0).toISOString(), now), "3 déc. 2025");
  assert.equal(shortWhen("nope", now), "");
});
