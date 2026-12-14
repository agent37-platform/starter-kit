import assert from "node:assert/strict";
import { test } from "node:test";

import { marksQueue, replayChanges } from "./marks-queue.ts";

type Pins = string[];
const pin = (k: string) => (m: Pins) => (m.includes(k) ? m : [...m, k]);

function bench(initial: Pins = []) {
  const io = { account: [...initial] as Pins, local: [...initial] as Pins, up: true, reads: 0, writes: 0, waiting: false };
  const q = marksQueue<Pins>({
    read: async () => (io.reads++, io.up ? [...io.account] : null),
    write: async (v) => {
      io.writes++;
      if (!io.up) return false;
      io.account = [...v];
      return true;
    },
    local: () => io.local,
    store: (v) => {
      io.local = [...v];
    },
    merge: (server) => server,
    waiting: (yes) => {
      io.waiting = yes;
    },
  });
  return { io, q };
}

test("a change is shown at once and reaches the account", async () => {
  const { io, q } = bench();
  assert.deepEqual(q.change(pin("a")), ["a"]);
  await q.settled();
  assert.deepEqual(io.account, ["a"]);
  assert.equal(q.waiting(), 0);
});

test("a change made on the account's latest copy keeps the other computer's pins", async () => {
  const { io, q } = bench();
  io.account = ["b"];
  q.change(pin("a"));
  await q.settled();
  assert.deepEqual(io.account, ["b", "a"]);
});

test("a failed write is sent again by the next read, and the other computer's pin then shows", async () => {
  const { io, q } = bench();
  io.up = false;
  q.change(pin("a"));
  await q.settled();
  assert.equal(q.waiting(), 1);
  assert.equal(io.waiting, true);
  io.up = true;
  io.account = ["c"]; // pinned meanwhile on the other computer
  await q.refresh(); // sends "a" on top of "c"
  assert.deepEqual(io.account, ["c", "a"]);
  assert.equal(q.waiting(), 0);
  assert.equal(io.waiting, false);
  io.account = ["c", "a", "d"];
  await q.refresh();
  assert.deepEqual(io.local, ["c", "a", "d"]);
});

test("an unreadable account copy sends nothing over it", async () => {
  const { io, q } = bench(["x"]);
  io.up = false;
  q.change(pin("a"));
  await q.settled();
  assert.equal(io.writes, 0);
  assert.deepEqual(io.account, ["x"]);
});

test("a read that left before a change is dropped", async () => {
  const { io, q } = bench();
  let release: (v: Pins) => void = () => {};
  const slow = new Promise<Pins>((r) => (release = r));
  const queue = marksQueue<Pins>({
    read: () => (io.reads++ === 0 ? slow : Promise.resolve([...io.account])),
    write: async (v) => ((io.account = [...v]), true),
    local: () => io.local,
    store: (v) => {
      io.local = [...v];
    },
    merge: (s) => s,
  });
  const reading = queue.refresh();
  queue.change(pin("a"));
  release(["old"]);
  await reading;
  await queue.settled();
  assert.deepEqual(io.local, ["a"]);
  void q;
});

test("changes are replayed in order", () => {
  assert.deepEqual(replayChanges<Pins>([], [pin("a"), pin("b"), pin("a")]), ["a", "b"]);
});
