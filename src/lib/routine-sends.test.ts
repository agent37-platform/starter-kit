import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";

import {
  APPROVE_PATH,
  checkChoice,
  checkRecipient,
  consigneSha256,
  envelopeOf,
  grantLine,
  grantReply,
  grantViews,
  CONSIGNE_CHANGED,
  dropInit,
  isSha256,
  parseGrants,
  parseRecipients,
  permissionBody,
  routineChannels,
  routineSendsPath,
} from "./routine-sends.ts";

describe("destinataires", () => {
  it("adresses, @domaines et numéros internationaux, normalisés", () => {
    assert.deepEqual(checkRecipient(" Awa@Client.CI "), { value: "awa@client.ci" });
    assert.deepEqual(checkRecipient("@client.com"), { value: "@client.com" });
    assert.deepEqual(checkRecipient("+225 07 00 00 00 00"), { value: "+2250700000000" });
    assert.deepEqual(checkRecipient("002250700000000"), { value: "+2250700000000" });
  });

  it("@domaine d'une messagerie publique : c'est le back-office qui tranche, sa liste est la seule (F2)", () => {
    assert.deepEqual(checkRecipient("@gmail.com"), { value: "@gmail.com" });
    assert.deepEqual(checkRecipient("client@gmail.com"), { value: "client@gmail.com" });
    assert.ok("error" in checkRecipient("@client"));
  });

  it("un numéro par numéro : pas de préfixe, pas de numéro local", () => {
    assert.ok("error" in checkRecipient("+225"));
    assert.ok("error" in checkRecipient("0700000000"));
    assert.ok("error" in checkRecipient("+225*"));
    assert.ok("error" in checkRecipient("bonjour"));
  });

  it("une liste tapée : doublons retirés, refus nommés, 20 au plus", () => {
    const r = parseRecipients("a@x.com, a@x.com; @x\n+2250700000000");
    assert.deepEqual(r.values, ["a@x.com", "+2250700000000"]);
    assert.equal(r.errors.length, 1);
    const many = parseRecipients(Array.from({ length: 21 }, (_, i) => `p${i}@x.com`).join(","));
    assert.match(many.errors[0], /20 destinataires/);
  });
});

describe("choix du membre", () => {
  const base = { portee: "repondre", canaux: ["gmail", "inconnu"], plafondJour: 200 };
  it("portée, canaux connus, plafond 1–1000", () => {
    assert.deepEqual(checkChoice(base), { portee: "repondre", canaux: ["gmail"], destinataires: [], plafondJour: 200 });
    assert.ok("error" in checkChoice({ ...base, plafondJour: 0 }));
    assert.ok("error" in checkChoice({ ...base, plafondJour: 1001 }));
    assert.ok("error" in checkChoice({ ...base, canaux: ["inconnu"] }));
    assert.ok("error" in checkChoice({ ...base, portee: "partout" }));
  });
  it("« À ces destinataires » : au moins un, tous valables", () => {
    assert.ok("error" in checkChoice({ ...base, portee: "destinataires", destinataires: [] }));
    assert.ok("error" in checkChoice({ ...base, portee: "destinataires", destinataires: ["bonjour"] }));
    const ok = checkChoice({ ...base, portee: "destinataires", destinataires: ["A@b.com"] });
    assert.deepEqual(ok, { portee: "destinataires", canaux: ["gmail"], destinataires: ["a@b.com"], plafondJour: 200 });
  });
  it("corps du back-office : destinataires seulement pour leur portée", () => {
    const body = permissionBody({ profile: "c__awa", job: "j1", consigneSha256: "f".repeat(64), choice: { portee: "tous", canaux: ["whatsapp"], destinataires: [], plafondJour: 50 }, source: "app" });
    assert.deepEqual(body, { profil: "c__awa", job: "j1", consigne_sha256: "f".repeat(64), canaux: ["whatsapp"], portee: "tous", plafond_jour: 50, source: "app" });
  });
});

describe("contrat", () => {
  it("empreinte = sha256 hex des octets UTF-8 de la consigne", async () => {
    const prompt = "Réponds aux clients — sans pièce jointe ✅";
    assert.equal(await consigneSha256(prompt), createHash("sha256").update(Buffer.from(prompt, "utf8")).digest("hex"));
  });
  it("enveloppe : forme seulement, rien d'autre ne passe", () => {
    const e = { v: 1, kid: "bo-2026-12", payload: "eyJraW5kIjoiYWNjb3JkLXJvdXRpbmUifQ", sig: "c2ln" };
    assert.deepEqual(envelopeOf({ envelope: e }), e);
    assert.equal(envelopeOf({ envelope: { ...e, v: 2 } }), null);
    assert.equal(envelopeOf({ envelope: { ...e, payload: "pas du base64!" } }), null);
    assert.equal(envelopeOf(e), null);
  });
  it("chemins du back-office et de la passerelle", () => {
    assert.equal(APPROVE_PATH, "/app/pending-sends/approve");
    assert.equal(routineSendsPath(), "/v1/routine-sends");
    assert.equal(routineSendsPath("a b", "?profile=x"), "/v1/routine-sends/a%20b?profile=x");
  });
  it("liste de l'instance : route absente → null, lignes invalides écartées", () => {
    assert.deepEqual(parseGrants(404, null), { grants: null });
    assert.equal(parseGrants(500, null), "error");
    const read = parseGrants(200, { data: [{ job: "j1", portee: "repondre", canaux: ["gmail"], plafond_jour: 30, consigne_sha256: "a".repeat(64) }, { job: "j2" }] });
    assert.ok(typeof read === "object" && read.grants?.length === 1);
    if (typeof read === "object" && read.grants) assert.deepEqual(grantViews(read.grants), { j1: { job: "j1", portee: "repondre", canaux: ["gmail"], destinataires: [], plafondJour: 30, ancien: false } });
  });
  it("réponses de l'instance traduites pour le membre", () => {
    assert.equal(grantReply(201, null).http, 200);
    assert.equal(grantReply(404, null).code, "unsupported");
    assert.equal(grantReply(403, { error: { code: "consigne_changed" } }).code, "consigne_changed");
    assert.equal(grantReply(503, null).http, 502);
  });
});

describe("écran", () => {
  it("canaux d'envoi connus, dans l'ordre, sans doublon", () => {
    assert.deepEqual(routineChannels(["slack", "GMAIL", "notion", null, "gmail", "agentmail"]), ["gmail", "agentmail", "slack"]);
  });
  it("le repère d'une routine", () => {
    assert.equal(grantLine({ portee: "repondre", canaux: ["gmail", "whatsapp"], destinataires: [], plafondJour: 200 }), "Écrit seule aux personnes qui lui écrivent · Gmail, WhatsApp · 200 par jour");
    assert.equal(grantLine({ portee: "destinataires", canaux: ["gmail"], destinataires: ["a@b.com", "@c.com"], plafondJour: 5 }), "Écrit seule à 2 destinataires · Gmail · 5 par jour");
  });
});

describe("correctifs A", () => {
  it("M4 : la consigne refusée par l'instance se dit « a changé », l'empreinte envoyée est un sha256", () => {
    assert.deepEqual(grantReply(403, { status: "forbidden", code: "consigne" }), { http: 409, code: "consigne_changed", message: CONSIGNE_CHANGED });
    assert.equal(grantReply(403, { status: "forbidden", code: "cible" }).code, "cible");
    assert.ok(isSha256("a".repeat(64)) && !isSha256("A".repeat(64)) && !isSha256(undefined) && !isSha256("a".repeat(63)));
  });
  it("retrait : le retrait signé du back-office part à l'instance, sinon un DELETE nu", () => {
    const e = { v: 1 as const, kid: "prod-1", payload: "eyJ9", sig: "c2ln" };
    assert.deepEqual(dropInit(null), { method: "DELETE" });
    const init = dropInit(e);
    assert.equal(init.method, "DELETE");
    assert.deepEqual(JSON.parse(init.body ?? ""), { envelope: e });
  });
});

describe("plusieurs accords par routine (app + « Toujours » + I73)", () => {
  const sha = "b".repeat(64);
  it("regroupés par job : portée la plus large, destinataires et canaux réunis, plafond signé le plus haut", () => {
    const read = parseGrants(200, { data: [
      { job: "j1", portee: "destinataires", canaux: ["gmail"], destinataires: ["a@x.com"], plafond_jour: 50, consigne_sha256: sha },
      { job: "j1", portee: "repondre", canaux: ["whatsapp"], destinataires: [], plafond_jour: 200, consigne_sha256: sha },
      { job: "j1", envelope: null, destinataires: ["a@x.com", "b@x.com"], canaux: ["gmail"] },
    ] });
    assert.ok(typeof read === "object" && read.grants);
    if (typeof read === "object" && read.grants) {
      assert.deepEqual(grantViews(read.grants).j1, { job: "j1", portee: "repondre", canaux: ["gmail", "whatsapp"], destinataires: ["a@x.com", "b@x.com"], plafondJour: 200, ancien: false });
    }
  });
  it("un accord ancien seul (enveloppe nulle) se lit sans planter et se dit limité", () => {
    const read = parseGrants(200, { data: [{ job: "j9", envelope: null, destinataires: ["+2250700000000"] }] });
    assert.ok(typeof read === "object" && read.grants);
    if (typeof read === "object" && read.grants) {
      const v = grantViews(read.grants).j9;
      assert.deepEqual(v, { job: "j9", portee: "destinataires", canaux: [], destinataires: ["+2250700000000"], plafondJour: 50, ancien: true });
      assert.equal(grantLine(v), "Accord ancien, limité : écrit seule à +2250700000000 · 50 par passage");
    }
  });
});
