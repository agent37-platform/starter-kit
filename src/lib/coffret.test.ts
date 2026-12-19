import assert from "node:assert/strict";
import { test } from "node:test";
import { connexionUrl, isFormPath, isLandingPath, activatedView, callKeyOf, coffretVoiceOf, cardOfCode, homeCard, cardOfProfile, cardView, coffretHidden, coffretMode, coffretVisible, isConversationClosed, isExpertStarting, isOpeningMessage, memberCards, canonicalCode, checkRegistration, checkReturning, coffretRedirect, decodeFirstName, encodeFirstName, helloName, isCompanyAccess, LINK_TOKEN, linkRefusal, linkRefusalMessage, displayCode, welcomeView, OPENING_PREFIX, welcomeOf, retryable, retryAfterSeconds, sessionOutcome, stepOf, type MemberCard } from "./coffret.ts";
import { visibleHistory } from "./compaction.ts";
import { sessionTitle } from "./session-title.ts";


test("a card code is typed freely and read without ambiguous signs", () => {
  for (const raw of ["7KQ2-M9XD", "7kq2 m9xd", "FATIMA · 7KQ2-M9XD", "7KQ2M9XD"]) assert.equal(canonicalCode(raw), "7KQ2M9XD", raw);
  for (const raw of ["7KQ2-M9X", "OKQ2-M9XD", "1KQ2-M9XD", "", null, "x".repeat(70)]) assert.equal(canonicalCode(raw), null, String(raw));
  assert.equal(displayCode("7KQ2M9XD"), "7KQ2-M9XD");
});

test("the coffret's short addresses lead to its pages, on its host only", () => {
  const host = "christmas-with-yelema.app.yelema.ai";
  assert.equal(coffretRedirect(host, "/"), "/noel");
  assert.equal(coffretRedirect(host, "/", true), null, "signed in: the app's home, not a loop through /noel");
  assert.equal(coffretRedirect(host, "/fatima", true), "/", "signed in: straight to the Experts");
  assert.equal(coffretRedirect(host, "/fatima"), "/noel/carte/fatima");
  assert.equal(coffretRedirect(host, "/santa/"), "/noel/carte/pere-noel");
  assert.equal(coffretRedirect(host, "/c/7KQ2M9XD"), "/noel/c/7KQ2M9XD");
  assert.equal(coffretRedirect(host, "/confirmer/" + "a".repeat(43)), "/noel/confirmer/" + "a".repeat(43));
  assert.equal(coffretRedirect(host, "/conversations"), null);
  assert.equal(coffretRedirect(host, "/noel/fatima"), null);
  assert.equal(coffretRedirect("sotra.app.yelema.ai", "/fatima"), null);
  assert.equal(coffretRedirect(null, "/"), null);
});

test("registration at the scan: four fields, consent, optional job title and phone; the welcome keeps valid codes only", () => {
  const ok = { firstName: "Awa", lastName: "Koné", email: "Awa@Sotra.ci", company: "SOTRA", consent: true };
  const r = checkRegistration(ok);
  assert.ok(r.ok && r.value.email === "awa@sotra.ci");
  assert.ok(r.ok && !("jobTitle" in r.value) && !("phone" in r.value), "empty optional fields are not sent");
  const field = (x: { ok: boolean; field?: string }) => (x.ok ? null : x.field);
  assert.equal(field(checkRegistration({ ...ok, company: "" })), "company");
  assert.equal(field(checkRegistration({ ...ok, consent: false })), "consent");
  assert.equal(field(checkRegistration({ ...ok, jobTitle: "x".repeat(81) })), "jobTitle");
  assert.equal(field(checkRegistration({ ...ok, jobTitle: "<b>DG</b>" })), "jobTitle");
  for (const phone of ["+225 07 08 09 10 11", "(01) 23.45-67", "0707070707"]) assert.ok(checkRegistration({ ...ok, phone }).ok, phone);
  for (const phone of ["abc", "12345", "+".repeat(3), "1".repeat(31), "07 <script>"]) assert.equal(field(checkRegistration({ ...ok, phone })), "phone", phone);
  const full = checkRegistration({ ...ok, jobTitle: "  Directrice   RH ", phone: " +225 0707 " });
  assert.ok(full.ok && full.value.jobTitle === "Directrice RH" && full.value.phone === "+225 0707");
  const w = welcomeView({ company: "SOTRA", firstName: "Awa", codes: [{ slug: "fatima", name: "Fatima", role: "Marketing", gift: "x", code: "7KQ2-M9XD" }, { code: "bad" }] });
  assert.deepEqual(w.codes.map((c) => c.code), ["7KQ2-M9XD"]);
});

test("coming back: family name and company, both bounded", () => {
  assert.deepEqual(checkReturning({ lastName: " Koné ", company: " SOTRA  CI " }), { ok: true, value: { lastName: "Koné", company: "SOTRA CI" } });
  const field = (x: { ok: boolean; field?: string }) => (x.ok ? null : x.field);
  assert.equal(field(checkReturning({ lastName: "", company: "SOTRA" })), "lastName");
  assert.equal(field(checkReturning({ lastName: "x".repeat(61), company: "SOTRA" })), "lastName");
  assert.equal(field(checkReturning({ lastName: "Koné", company: "x".repeat(121) })), "company");
  assert.equal(field(checkReturning({ lastName: "Koné", company: "<a>" })), "company");
  assert.equal(field(checkReturning(null)), "lastName");
});

test("the e-mailed link: token shape, and a refusal said in fixed words only", () => {
  assert.ok(LINK_TOKEN.test("a".repeat(43)));
  for (const t of ["a".repeat(42), "a".repeat(44), "a".repeat(42) + "/", "a".repeat(42) + "."]) assert.equal(LINK_TOKEN.test(t), false, t);
  assert.deepEqual([404, 425, 409, 410, 429, 500, 503].map(linkRefusal), ["unknown", "not_open", "not_ready", "closed", "limited", "unavailable", "unavailable"]);
  assert.equal(linkRefusalMessage("unknown"), "Lien inconnu : entre avec ton nom et celui de ton entreprise.");
  for (const raw of [undefined, "", "toString", "<b>x</b>", ["unknown"]]) assert.equal(linkRefusalMessage(raw), null, String(raw));
});

test("the welcome's first name: bounded in its cookie, never « Accès » for a company account", () => {
  assert.equal(encodeFirstName(" Aïcha Marie "), "A%C3%AFcha%20Marie");
  assert.equal(decodeFirstName(encodeFirstName("Aïcha Marie")), "Aïcha Marie");
  assert.equal(encodeFirstName("x".repeat(80))?.length, 60);
  assert.equal(encodeFirstName(""), null);
  assert.equal(encodeFirstName(42), null);
  assert.equal(decodeFirstName("%E0%A4%A"), null);
  assert.equal(decodeFirstName(undefined), null);
  assert.ok(isCompanyAccess("acces-e12@christmas-with-yelema.app.yelema.ai"));
  assert.equal(isCompanyAccess("acces-12@x.ai"), false);
  assert.equal(isCompanyAccess("awa@sotra.ci"), false);
  assert.equal(helloName(null, "acces-e1@x.ai"), "");
  assert.equal(helloName("Awa", "acces-e1@x.ai"), "Awa");
  assert.equal(helloName(null, "awa@sotra.ci"), "awa");
  assert.equal(helloName("Awa", "awa@sotra.ci"), "Awa");
});

test("the back office's view is reduced to what the page shows, unknown values neutral", () => {
  const v = cardView({ state: "active", expert: { key: "kouassi-noel", name: "Kouassi", role: "Commercial", gift: "Votre pitch commercial" }, askChildren: false, ready: true, daysLeft: 9.6, closesAt: "2026-12-30T00:00:00Z", extra: "x" });
  assert.deepEqual(v, { state: "active", code: null, expert: { key: "kouassi-noel", name: "Kouassi", role: "Commercial", gift: "Votre pitch commercial" }, askChildren: false, ready: true, daysLeft: 9, closesAt: "2026-12-30T00:00:00Z" });
  assert.equal(cardView({ state: "hacked" }).state, "void");
  assert.equal(cardView(null).expert.name, "ton Expert");
  assert.equal(cardView({ state: "active", code: "C3-0007" }).code, "C3-0007");
  assert.equal(activatedView({ state: "provisioning", signIn: "email" }).signIn, "email");
  assert.equal(activatedView({ state: "provisioning", signIn: "other" }).signIn, null);
});

test("a member's cards keep only well-formed profiles", () => {
  const cards = memberCards({ data: [{ code: "C1", profile: "u-abc123__kouassi-noel", state: "active", expert: { key: "kouassi-noel", name: "Kouassi" } }, { profile: "../etc" }, null] });
  assert.equal(cards.length, 1);
  assert.equal(cardOfProfile(cards, "u-abc123__kouassi-noel")?.code, "C1");
  assert.equal(cardOfProfile(cards, "u-abc123__fatima-noel"), null);
  assert.equal(cardOfProfile(null, "x"), null);
  assert.deepEqual(memberCards({}), []);
});

test("where a card leads", () => {
  assert.equal(stepOf({ state: "new", ready: false }, false), "landing");
  assert.equal(stepOf({ state: "provisioning", ready: false }, true), "waiting");
  assert.equal(stepOf({ state: "active", ready: false }, false), "waiting");
  assert.equal(stepOf({ state: "active", ready: true }, true), "chat");
  assert.equal(stepOf({ state: "active", ready: true }, false), "waiting");
  assert.equal(stepOf({ state: "closed", ready: true }, true), "closed");
  assert.equal(stepOf({ state: "void", ready: false }, true), "void");
});

test("once ready: the code opens the session, or the access is over", () => {
  assert.equal(sessionOutcome(200, null), "go");
  assert.equal(sessionOutcome(409, "not_ready"), "wait");
  assert.equal(sessionOutcome(410, "card_retired"), "ended");
  assert.equal(sessionOutcome(403, "expired"), "retry");
  assert.ok(retryable(503, "coffret_full"));
  assert.ok(retryable(409, "busy"));
  assert.ok(!retryable(409, "already_open"));
  assert.ok(!retryable(422, "invalid_field"));
});

test("the opening message is never shown: live, in history, in the conversation's name", () => {
  const opening = `${OPENING_PREFIX} — présente-toi à Awa.`;
  assert.ok(isOpeningMessage({ role: "user", content: opening }));
  assert.ok(isOpeningMessage({ role: "user", content: `  ${opening}` }));
  assert.ok(!isOpeningMessage({ role: "assistant", content: opening }));
  assert.ok(!isOpeningMessage({ role: "user", content: `Peux-tu parler de l'${OPENING_PREFIX.toLowerCase()} ?` }));
  const rows = [
    { role: "user", content: opening },
    { role: "assistant", content: "Bonjour Awa, je suis Kouassi." },
    { role: "user", content: "Merci !" },
  ];
  assert.deepEqual(visibleHistory(rows).map((r) => r.content), ["Bonjour Awa, je suis Kouassi.", "Merci !"]);
  assert.equal(sessionTitle(null, opening), "Bienvenue");
  assert.equal(sessionTitle(opening, opening), "Bienvenue");
  assert.equal(sessionTitle("Mon pitch", opening), "Mon pitch");
});

test("a closed copy's refusal is told apart from any other 403", () => {
  assert.ok(isConversationClosed(403, { error: { code: "conversation_closed" } }));
  assert.ok(isConversationClosed(403, { code: "conversation_closed" }));
  assert.ok(!isConversationClosed(403, { error: { code: "forbidden" } }));
  assert.ok(!isConversationClosed(409, { error: { code: "conversation_closed" } }));
  assert.ok(!isConversationClosed(403, null));
});

const card = (code: string, key: string, state: MemberCard["state"]): MemberCard => ({ code, profile: `u__${code}`, state, expert: { key, name: key, role: "", gift: "" }, readyAt: null, closesAt: null, daysLeft: null, greetName: null });

test("coffret mode needs a card that still counts; a void card alone does not", () => {
  assert.equal(coffretMode([]), false);
  assert.equal(coffretMode([card("C1", "kouassi-noel", "void")]), false);
  assert.equal(coffretMode([card("C1", "kouassi-noel", "void"), card("C2", "awa-noel", "closed")]), true);
});

test("the screens closed in coffret mode, and only those", () => {
  for (const p of ["/equipe", "/echanges", "/echanges/x", "/parametres/membres", "/parametres/organigramme", "/parametres/entreprise", "/parametres/instances"]) assert.ok(coffretHidden(p), p);
  for (const p of ["/", "/experts/x", "/parametres/profil", "/parametres/facturation", "/equipement"]) assert.ok(!coffretHidden(p), p);
});

test("the card a token leads to: its code first, its Expert only without one, never a void card", () => {
  const cards = [card("C1", "kouassi-noel", "void"), card("C2", "kouassi-noel", "active"), card("C3", "kouassi-noel", "closed")];
  assert.equal(cardOfCode(cards, "C3", "kouassi-noel")?.code, "C3");
  assert.equal(cardOfCode(cards, null, "kouassi-noel")?.code, "C2");
  assert.equal(cardOfCode(cards, "C1", "kouassi-noel"), null);
  assert.equal(cardOfCode(cards, "C9", "kouassi-noel"), null);
});

test("an expert still starting is told apart, with its Retry-After bounded", () => {
  assert.ok(isExpertStarting(503, { error: { code: "expert_starting" } }));
  assert.ok(!isExpertStarting(503, { error: { code: "migrating" } }));
  assert.ok(!isExpertStarting(502, { error: { code: "expert_starting" } }));
  assert.equal(retryAfterSeconds("5"), 5);
  assert.equal(retryAfterSeconds("9999"), 120);
  for (const h of [null, "", "0", "-3", "1.5", "Wed, 21 Oct 2026 07:28:00 GMT"]) assert.equal(retryAfterSeconds(h), null, String(h));
});

test("the welcome is shown at once, addressed to the registrant, for the coffret's Experts only", () => {
  const w = welcomeOf({ expert: { key: "adjoua-noel", name: "Adjoua", role: "", gift: "" }, greetName: "Selim" });
  assert.match(w ?? "", /^Joyeux Noël Selim ! Je suis Adjoua\./);
  assert.match(welcomeOf({ expert: { key: "pere-noel", name: "Père Noël", role: "", gift: "" }, greetName: null }) ?? "", /^Joyeux Noël ! Je suis le Père Noël\./);
  assert.equal(welcomeOf({ expert: { key: "koffi", name: "Koffi", role: "", gift: "" }, greetName: "Selim" }), null);
  assert.match(welcomeOf({ expert: { key: "adjoua-noel", name: "Adjoua", role: "", gift: "" }, greetName: "SOTRA" }, "Awa") ?? "", /^Joyeux Noël Awa ! Je suis Adjoua\./);
  assert.match(welcomeOf({ expert: { key: "adjoua-noel", name: "Adjoua", role: "", gift: "" }, greetName: "SOTRA" }, null) ?? "", /^Joyeux Noël SOTRA !/);
  assert.equal(memberCards({ data: [{ profile: "u-abc123__adjoua-noel", greetName: "Selim" }] })[0]?.greetName, "Selim");
});

test("the thread hides the opening and the empty bubble waiting on it, never a real reply", () => {
  const open = { role: "user", content: `${OPENING_PREFIX} — x` };
  const blank = { role: "assistant", content: "" };
  const reply = { role: "assistant", content: "Bonjour Awa" };
  assert.deepEqual(coffretVisible([open, blank, open, blank]), []);
  assert.deepEqual(coffretVisible([open, blank, open, reply]), [reply]);
  assert.deepEqual(coffretVisible([open, { role: "assistant", content: "", tools: [{}] }]).length, 1);
  assert.deepEqual(coffretVisible([{ role: "user", content: "Salut" }, blank]).length, 2);
});

test("connexion par e-mail : la carte ouverte d’abord, sinon les livrables d’une carte finie", () => {
  const card = (code: string, state: MemberCard["state"]): MemberCard => ({ code, profile: `u-abcdef__${code}`, state, expert: { key: "k", name: "K", role: "", gift: "" }, readyAt: null, closesAt: null, daysLeft: null, greetName: null });
  assert.deepEqual(homeCard([card("a", "closed"), card("b", "active")]), { card: card("b", "active"), tab: "chat" });
  assert.deepEqual(homeCard([card("a", "void"), card("c", "closed")]), { card: card("c", "closed"), tab: "files" });
  assert.equal(homeCard([card("a", "void")]), null);
});

// ---- Les Experts du coffret dans l'app ------------------------------------------------------------------
import { coffretBaseKey as baseKey, coffretCardOf as cardOf, coffretName as nameOf, coffretTitle as titleOf } from "./coffret.ts";

test("coffretCardOf : par clé de catalogue ou profil, jamais un Expert hors coffret", () => {
  assert.equal(cardOf({ catalogueKey: "djeneba-noel", profileId: "x" })?.name, "Djénéba");
  assert.equal(cardOf({ catalogueKey: null, profileId: "acme__fatima-noel" })?.name, "Fatima");
  assert.equal(cardOf({ catalogueKey: "pere-noel", profileId: "u-abc123__pere-noel" })?.name, "Père Noël");
  assert.equal(cardOf({ catalogueKey: "fatima", profileId: "acme__fatima" }), null);
  assert.equal(cardOf({ catalogueKey: "djeneba", profileId: "djeneba-noelle" }), null);
});

test("coffretName : le prénom propre à la place du nom technique, jamais à la place d'un nom choisi", () => {
  const djeneba = cardOf({ profileId: "djeneba-noel" })!;
  const santa = cardOf({ profileId: "pere-noel" })!;
  assert.equal(nameOf("Djeneba noel", djeneba), "Djénéba");
  assert.equal(nameOf("Djénéba", djeneba), "Djénéba");
  assert.equal(nameOf("Pere noel", santa), "Père Noël");
  assert.equal(nameOf("Mon assistante", djeneba), "Mon assistante");
});

test("coffretTitle et coffretBaseKey", () => {
  const koffi = cardOf({ profileId: "koffi-noel" })!;
  const santa = cardOf({ profileId: "pere-noel" })!;
  assert.equal(titleOf(santa, "coffret noel"), "Conteur de Noël");
  assert.equal(titleOf(koffi, "Design de marque"), "Design de marque");
  assert.equal(titleOf(koffi, "coffret noel"), "Design de marque");
  assert.equal(baseKey(koffi), "koffi");
  assert.equal(baseKey(santa), null);
});

test("coffretHidden ferme aussi Analytics", () => {
  assert.equal(coffretHidden("/parametres/analytics"), true);
  assert.equal(coffretHidden("/parametres/apparence"), false);
  assert.equal(coffretHidden("/integrations"), true);
  assert.equal(coffretHidden("/integrations/connecteurs"), true);
  assert.equal(coffretHidden("/integrations/mcp", true), false);
  assert.equal(coffretHidden("/equipe", true), true);
});

test("a coffret Expert is called by its card's key, with the voice of the same Expert outside the coffret", () => {
  assert.equal(callKeyOf({ catalogueKey: null, profileId: "e001__koffi-noel" }), "koffi-noel");
  assert.equal(callKeyOf({ catalogueKey: null, profileId: "e001__pere-noel" }), "pere-noel");
  assert.equal(callKeyOf({ catalogueKey: "fatima", profileId: "fatima" }), "fatima");
  assert.equal(callKeyOf({ catalogueKey: null, profileId: "notes-internes" }), null);
  assert.deepEqual(coffretVoiceOf("koffi-noel"), { base: "koffi" });
  assert.deepEqual(coffretVoiceOf("djeneba-noel"), { base: "djeneba" });
  assert.deepEqual(coffretVoiceOf("pere-noel"), { voice: "nicolas", pronoun: "il" });
  assert.equal(coffretVoiceOf("koffi"), null);
});

test("a card's page is the static landing, named by its key; nothing else under /noel/carte is", () => {
  for (const p of ["/noel/carte/fatima", "/noel/carte/pere-noel/", "/noel/carte/djeneba"]) assert.equal(isLandingPath(p), true, p);
  for (const p of ["/noel/carte/santa", "/noel/carte/index.html", "/noel/carte/inscription.html", "/noel/carte/img/box.webp", "/noel/fatima", "/noel/carte/"]) assert.equal(isLandingPath(p), false, p);
});

test("/noel leads to the mockup's sign-in form; only a known link refusal travels with it", () => {
  assert.equal(connexionUrl(), "/connexion");
  assert.equal(connexionUrl("not_ready"), "/connexion?lien=not_ready");
  assert.equal(connexionUrl("<b>x</b>"), "/connexion");
  for (const p of ["/connexion", "/inscription/"]) assert.equal(isFormPath(p), true, p);
  for (const p of ["/connexion/x", "/noel/inscription", "/login"]) assert.equal(isFormPath(p), false, p);
});

test("sign-in accepts an e-mail alone (normalised), or a name and a company", () => {
  assert.deepEqual(checkReturning({ email: "  Awa@Orange.CI " }), { ok: true, value: { email: "awa@orange.ci" } });
  assert.equal(checkReturning({ email: "pas-une-adresse" }).ok, false);
  assert.deepEqual(checkReturning({ lastName: "Koné", company: "Orange CI" }), { ok: true, value: { lastName: "Koné", company: "Orange CI" } });
});
