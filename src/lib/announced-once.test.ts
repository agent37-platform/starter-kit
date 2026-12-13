import assert from "node:assert/strict";
import { test } from "node:test";
import { ANNOUNCED_MAX, firstTime } from "./announced-once.ts";

const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

test("une tâche confiée n'est annoncée qu'une fois, quelle que soit la relecture", () => {
  const s = memory();
  assert.equal(firstTime(s, "k", "s1"), true);
  assert.equal(firstTime(s, "k", "s1"), false);
  assert.equal(firstTime(s, "k", "s1"), false);
  assert.equal(firstTime(s, "k", "s2"), true);
});

test("la liste reste bornée", () => {
  const s = memory();
  for (let i = 0; i <= ANNOUNCED_MAX; i++) firstTime(s, "k", `s${i}`);
  assert.equal(firstTime(s, "k", "s0"), true);
});
