import assert from "node:assert/strict";
import { test } from "node:test";

import { startsDrag } from "./row-drag.ts";

type Fake = { tag: string; parent: Fake | null; contains(n: unknown): boolean; closest(s: string): unknown };
const node = (tag: string, parent: Fake | null = null): Fake => {
  const n: Fake = {
    tag,
    parent,
    contains: (o) => {
      for (let c = o as Fake | null; c; c = c.parent) if (c === n) return true;
      return false;
    },
    closest: (s) => {
      for (let c: Fake | null = n; c; c = c.parent) if (s.split(", ").includes(c.tag)) return c;
      return null;
    },
  };
  return n;
};

test("a pinned row drags from itself, never from its menu, its rename field or the keys of what it holds", () => {
  const row = node("div");
  const button = node("button", row);
  const label = node("span", button);
  const menu = node("[aria-haspopup]", row);
  const rename = node("input", row);
  const portaled = node("[role=menu]");
  assert.equal(startsDrag(row, label, false), true);
  assert.equal(startsDrag(row, menu, false), false);
  assert.equal(startsDrag(row, rename, false), false);
  assert.equal(startsDrag(row, portaled, false), false);
  // Space and Enter open the conversation, its menu or end a rename: they drag only from the row's own focus.
  assert.equal(startsDrag(row, button, true), false);
  assert.equal(startsDrag(row, rename, true), false);
  assert.equal(startsDrag(row, row, true), true);
});
