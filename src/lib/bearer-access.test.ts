import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { describe, it } from "node:test";

import { BEARER_HEADER, bearerDecision, bearerRoute, phoneDeletesFile, phoneMayDelete, routinePatchAllowed, type BearerRequest } from "./bearer-access.ts";
import { verifyEs256, type Jwk } from "./jwt.ts";

const ISS = "https://ref.supabase.co/auth/v1";
const NOW_S = 1_762_000_000;
const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const jwk: Jwk = { ...(publicKey.export({ format: "jwk" }) as Jwk), kid: "k1", alg: "ES256" };
function token(payload: Record<string, unknown>): string {
  const input = `${b64({ alg: "ES256", kid: "k1", typ: "JWT" })}.${b64({ aud: "authenticated", iss: ISS, sub: "user-1", ...payload })}`;
  return `${input}.${sign("sha256", Buffer.from(input), { key: privateKey, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
}
// The real check of the session cookie's token (lib/session.ts verifiedAccessToken), at a fixed time.
const verify = async (t: string) => {
  const c = verifyEs256(t, [jwk], { issuer: ISS, audience: "authenticated", nowS: NOW_S });
  return c.ok ? c.claims : null;
};
const good = token({ exp: NOW_S + 3600 });
const req = (over: Partial<BearerRequest> = {}): BearerRequest => ({
  method: "GET", pathname: "/api/agents/inst00001/deliverables", hasCookieSession: false, authorization: `Bearer ${good}`, workspaceHeader: "ws1", workspace: "ws1", ...over,
});

describe("🔒 jeton de l'app mobile sur les routes d'instance", () => {
  it("un jeton valide devient la session de cette seule requête (mêmes contrôles d'accès que le cookie ensuite)", async () => {
    assert.deepEqual(await bearerDecision(req(), verify), { session: { accessToken: good, refreshToken: "", expiresAt: NOW_S + 3600 } });
    for (const p of ["files/tree", "files/content", "files/thumb", "events"]) assert.ok(bearerRoute("GET", `/api/agents/inst00001/${p}`), p);
    assert.ok(bearerRoute("GET", "/api/agents/inst00001/experts/unifood__fatima/jour-zero"));
    assert.ok(!bearerRoute("POST", "/api/agents/inst00001/experts/unifood__fatima/jour-zero"));
    assert.ok(bearerRoute("GET", "/api/agents/inst00001/experts/unifood__fatima/tableau"));
    assert.ok(!bearerRoute("POST", "/api/agents/inst00001/experts/unifood__fatima/tableau"));
  });

  it("le chat du téléphone : lire les conversations, écrire un tour, l'arrêter, répondre à une demande d'accord", () => {
    for (const p of ["chat/sessions", "chat/sessions/20261118_101200_ab12cd", "chat/by-profile", "chat/responses/resp_abc123/stream"]) assert.ok(bearerRoute("GET", `/api/agents/inst00001/${p}`), p);
    for (const p of ["chat/open", "chat/responses", "chat/responses/resp_abc123/cancel", "chat/responses/resp_abc123/approval", "chat/responses/resp_abc123/steer", "chat/files"]) assert.ok(bearerRoute("POST", `/api/agents/inst00001/${p}`), p);
    // The phone renames or deletes one conversation, never the list nor anything else.
    for (const m of ["PATCH", "DELETE"]) {
      assert.ok(bearerRoute(m, "/api/agents/inst00001/chat/sessions/20261118_101200_ab12cd"), m);
      for (const p of ["chat/sessions", "chat/by-profile", "chat/responses/resp_abc123", "files/content", "experts/unifood__fatima/jour-zero"]) assert.ok(!bearerRoute(m, `/api/agents/inst00001/${p}`), `${m} ${p}`);
    }
    // The parked sends: read the list, answer one; never delete, never another id shape.
    assert.ok(bearerRoute("GET", "/api/agents/inst00001/chat/pending-approvals"));
    assert.ok(bearerRoute("POST", "/api/agents/inst00001/chat/pending-approvals/0123456789abcdef"));
    assert.ok(!bearerRoute("POST", "/api/agents/inst00001/chat/pending-approvals"));
    assert.ok(!bearerRoute("DELETE", "/api/agents/inst00001/chat/pending-approvals/0123456789abcdef"));
    assert.ok(!bearerRoute("POST", "/api/agents/inst00001/chat/pending-approvals/../../files"));
    // Routines: list, and the on/off switch (the route refuses an edit); never create, delete, run.
    assert.ok(bearerRoute("GET", "/api/agents/inst00001/routines"));
    assert.ok(bearerRoute("PATCH", "/api/agents/inst00001/routines/abc123"));
    assert.ok(!bearerRoute("POST", "/api/agents/inst00001/routines"));
    assert.ok(!bearerRoute("DELETE", "/api/agents/inst00001/routines/abc123"));
    assert.ok(!bearerRoute("POST", "/api/agents/inst00001/routines/abc123/run"));
    // What a routine may send alone: read, withdraw; never sign a new one from the phone.
    assert.ok(bearerRoute("GET", "/api/agents/inst00001/routines/send-permissions"));
    assert.ok(bearerRoute("DELETE", "/api/agents/inst00001/routines/abc123/send-permission"));
    assert.ok(!bearerRoute("POST", "/api/agents/inst00001/routines/abc123/send-permission"));
    // A deliverable: delete one (the route narrows it, `phoneMayDelete`), find the conversation that wrote it.
    assert.ok(bearerRoute("DELETE", "/api/agents/inst00001/files"));
    assert.ok(bearerRoute("GET", "/api/agents/inst00001/files/origin"));
    for (const m of ["PATCH", "PUT", "POST"]) assert.ok(!bearerRoute(m, "/api/agents/inst00001/files"), m);
    assert.ok(phoneMayDelete("~/Livrables/Kouassi/devis.pdf"));
    assert.ok(phoneMayDelete("~/Livrables/Kouassi/Salon Agro/plan v2.pptx"));
    for (const p of ["~/Livrables", "~/Livrables/Kouassi", "~/Livrables/Kouassi/", "~/Livrables/Kouassi/../x.pdf", "~/Livrables/devis.pdf", "~/.hermes/config.yaml", "/home/node/Livrables/Kouassi/devis.pdf", "~/Livrables/Kouassi/.secret.txt", "~/Livrables/Kouassi/Dossier"])
      assert.ok(!phoneMayDelete(p), p);
    for (const p of ["/api/uploads", "/api/uploads/up_abc123/parts/0", "/api/uploads/up_abc123/parts/8", "/api/uploads/up_abc123/complete"]) assert.ok(bearerRoute("POST", p), p);
    for (const p of ["/api/uploads/up_abc123", "/api/uploads/up_abc123/parts/100", "/api/uploads/up_abc123/file"]) assert.ok(!bearerRoute("POST", p), p);
    for (const [m, p] of [
      ["POST", "chat/sessions/s1/share"],
      ["GET", "chat/sessions/s1/share"],
      ["GET", "chat/files"],
      ["GET", "chat/open"],
      ["POST", "chat/open/x"],
      ["GET", "chat/models"],
      ["POST", "chat/sessions"],
      ["GET", "chat/sessions/../../x"],
    ] as const) assert.equal(bearerRoute(m, `/api/agents/inst00001/${p}`), false, `${m} ${p}`);
  });

  it("🔒 une instance d'équipe : le téléphone ne supprime que dans le dossier de son membre", () => {
    assert.ok(phoneMayDelete("~/Livrables/u-aaaaaa/rapport.pdf", "u-aaaaaa"));
    assert.ok(phoneMayDelete("~/Livrables/u-aaaaaa/Salon/plan.pptx", "u-aaaaaa"));
    for (const p of ["~/Livrables/u-bbbbbb/rapport.pdf", "~/Livrables/u-aaaaaa2/rapport.pdf", "~/Livrables/Kouassi/devis.pdf"])
      assert.ok(!phoneMayDelete(p, "u-aaaaaa"), p);
    // Sans seat (instance individuelle), tout dossier d'Expert reste permis.
    for (const seat of [undefined, null, ""]) assert.ok(phoneMayDelete("~/Livrables/u-bbbbbb/rapport.pdf", seat));
  });

  it("🔒 le téléphone ne supprime jamais un dossier, même nommé comme un fichier", () => {
    const entries = [
      { name: "Salon.2026", type: "directory" as const },
      { name: "devis.pdf", type: "file" as const },
      { name: "lien.pdf", type: "symlink" as const },
    ];
    assert.ok(phoneMayDelete("~/Livrables/Kouassi/Salon.2026"));
    assert.ok(!phoneDeletesFile(entries, "~/Livrables/Kouassi/Salon.2026"));
    assert.ok(phoneDeletesFile(entries, "~/Livrables/Kouassi/devis.pdf"));
    assert.ok(phoneDeletesFile(entries, "~/Livrables/Kouassi/lien.pdf"));
    assert.ok(!phoneDeletesFile(entries, "~/Livrables/Kouassi/absent.pdf"));
  });

  it("🔒 une routine : le jeton du téléphone l'allume ou l'éteint, jamais ne la réécrit", () => {
    const phone = new Headers({ [BEARER_HEADER]: "1" });
    assert.ok(routinePatchAllowed(phone, { enabled: false }));
    const edit = { name: "x", task: "nouveau prompt", schedule: "*/5 * * * *" };
    const sneaky = { enabled: "true", task: "nouveau prompt" };
    assert.ok(!routinePatchAllowed(phone, edit));
    assert.ok(!routinePatchAllowed(phone, sneaky));
    assert.ok(routinePatchAllowed(new Headers(), edit));
  });

  it("les salons du téléphone : l'aperçu Buzz, la clé du téléphone, ouvrir un salon, prévenir qu'on a écrit", () => {
    for (const m of ["GET", "HEAD"] as const) assert.ok(bearerRoute(m, "/api/buzz"));
    for (const p of ["devices", "salons", "sent"]) assert.ok(bearerRoute("POST", `/api/buzz/${p}`), p);
    for (const [m, p] of [
      ["DELETE", "/api/buzz/devices"],
      ["PATCH", "/api/buzz/salons/0b2c3d4e-0000-4000-8000-000000000000"],
      ["DELETE", "/api/buzz/salons/0b2c3d4e-0000-4000-8000-000000000000"],
      ["POST", "/api/buzz/salons/0b2c3d4e-0000-4000-8000-000000000000/guests"],
      ["POST", "/api/buzz"],
      ["GET", "/api/buzz/devices"],
      ["GET", "/api/buzzx"],
    ] as const) assert.equal(bearerRoute(m, p), false, `${m} ${p}`);
  });

  it("le cookie garde la main : un jeton à côté ne change rien", async () => {
    assert.equal(await bearerDecision(req({ hasCookieSession: true }), verify), null);
    assert.equal(await bearerDecision(req({ hasCookieSession: true, authorization: "Bearer xxxxxxxxxxxxxxxxxxxxxxxxxxxx" }), verify), null);
  });

  it("jeton expiré, d'une autre clé ou illisible : 401", async () => {
    const refused = { refuse: { status: 401, code: "unauthorized", message: "Sign in required" } };
    assert.deepEqual(await bearerDecision(req({ authorization: `Bearer ${token({ exp: NOW_S - 1 })}` }), verify), refused);
    const other = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const input = `${b64({ alg: "ES256", kid: "k1" })}.${b64({ aud: "authenticated", iss: ISS, sub: "u", exp: NOW_S + 60 })}`;
    const forged = `${input}.${sign("sha256", Buffer.from(input), { key: other.privateKey, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
    assert.deepEqual(await bearerDecision(req({ authorization: `Bearer ${forged}` }), verify), refused);
    assert.deepEqual(await bearerDecision(req({ authorization: "Bearer aaaaaaaaaaaaaaaaaaaaaaaaa.bbbb.cccc" }), verify), refused);
    assert.deepEqual(await bearerDecision(req(), async () => { throw new Error("jwks down"); }), refused);
  });

  it("autre espace que celui de l'adresse : 404, sans même vérifier le jeton", async () => {
    let checked = false;
    const d = await bearerDecision(req({ workspaceHeader: "ws2" }), async (t) => ((checked = true), verify(t)));
    assert.deepEqual(d, { refuse: { status: 404, code: "not_found", message: "Cet espace n’existe pas." } });
    assert.equal(checked, false);
  });

  it("jamais ailleurs : écriture, autre route, autre forme d'en-tête ⇒ la porte habituelle (401 sans cookie)", async () => {
    for (const over of [
      { method: "PUT", pathname: "/api/agents/inst00001/files/content" },
      { method: "DELETE", pathname: "/api/agents/inst00001/files/content" },
      { pathname: "/api/agents/inst00001/chat" },
      { pathname: "/api/agents/inst00001/files" },
      { pathname: "/api/agents/inst00001/files/tree/x" },
      { pathname: "/api/me" },
      { authorization: `Basic ${good}` },
      { authorization: null },
    ] satisfies Partial<BearerRequest>[]) {
      assert.equal(await bearerDecision(req(over), verify), null, JSON.stringify(over));
    }
  });
});
