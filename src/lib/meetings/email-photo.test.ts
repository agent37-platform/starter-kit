import { test } from "node:test";
import assert from "node:assert/strict";
import { isMailPhotoSource, mailPhotoUrl, mayFetchFace } from "./email-icons.ts";

test("la photo du compte rendu passe par notre PNG, seulement depuis un hôte Yelema (Leslie 07/12)", () => {
  const face = "https://back-office.yelema.ai/api/public/experts/djeneba/avatar.png";
  const url = new URL(mailPhotoUrl("https://mstudio.app.yelema.ai", face, "DJ", "#301667"));
  assert.equal(url.origin + url.pathname, "https://mstudio.app.yelema.ai/api/meetings/photo/visage.png");
  assert.equal(url.searchParams.get("u"), face);
  assert.equal(url.searchParams.get("n"), "DJ");
  assert.equal(url.searchParams.get("c"), "301667");
  assert.equal(isMailPhotoSource("https://back-office.yelema.ai/api/public/expert-avatars/42.webp"), true);
  assert.equal(isMailPhotoSource("https://cdn.example.com/face.webp"), false);
  assert.equal(isMailPhotoSource("https://yelema.ai.evil.com/x.png"), false);
  assert.equal(isMailPhotoSource("http://back-office.yelema.ai/x.png"), false);
  assert.equal(isMailPhotoSource("https://user:pw@back-office.yelema.ai/x.png"), false);
  assert.equal(mailPhotoUrl("https://a.yelema.ai", "https://cdn.example.com/face.png", "DJ", "#301667"), "https://cdn.example.com/face.png");
});

test("photo du compte rendu : au-delà du débit, les initiales plutôt qu'un 429 ; jamais un hôte étranger", () => {
  const face = "https://back-office.yelema.ai/api/public/experts/djeneba/avatar.png";
  const never = () => assert.fail("débit consulté à tort");
  assert.equal(mayFetchFace(face, () => false, () => true), true);
  assert.equal(mayFetchFace(face, () => false, () => false), false);
  assert.equal(mayFetchFace(face, () => true, never), true);
  assert.equal(mayFetchFace("https://cdn.example.com/face.png", () => true, never), false);
});
