import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { publicSiteOrigin } from "../src/lib/site-url.ts";

const original = process.env.NEXT_PUBLIC_SITE_URL;
const REAL = "https://app.example.com";

afterEach(() => {
  if (original === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
  else process.env.NEXT_PUBLIC_SITE_URL = original;
});

for (const configured of [
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  "http://[::1]:3000",
  "http://[::1]",
  "[::1]:3000",
]) {
  test(`${configured} yields to a real request origin`, () => {
    process.env.NEXT_PUBLIC_SITE_URL = configured;
    assert.equal(publicSiteOrigin(REAL), REAL);
  });
}

test("a real configured site URL is not overridden by an IPv6 loopback request", () => {
  process.env.NEXT_PUBLIC_SITE_URL = REAL;
  assert.equal(publicSiteOrigin("http://[::1]:3000"), REAL);
});
