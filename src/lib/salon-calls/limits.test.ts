import assert from "node:assert/strict";
import { test } from "node:test";
import { BUSY_RETRY_MS, LAUNCH_GAP_MS, launchLimits, MEMBER_LAUNCHES, MEMBER_WINDOW_MS, retryWhenBusy, type LimitStore } from "./limits.ts";

function store<T>(): LimitStore<T> & { data: Map<string, T> } {
  const data = new Map<string, T>();
  return {
    data,
    read: async (k) => data.get(k),
    write: async (k, v) => void data.set(k, v),
    drop: async (k) => void data.delete(k),
  };
}

const T0 = Date.UTC(2026, 11, 4, 10);

test("lancement d'un appel : un par salon et par minute, libéré si la réunion n'a pas pu être créée", async () => {
  const limits = launchLimits({ salons: null, members: null });
  const first = await limits.hold("s1", "m1", T0);
  assert.equal(first.ok, true);
  assert.deepEqual(await limits.hold("s1", "m2", T0 + 1000), { ok: false, reason: "salon", retryAfter: 59 });
  assert.equal((await limits.hold("s2", "m2", T0 + 1000)).ok, true);
  assert.equal((await limits.hold("s1", "m2", T0 + LAUNCH_GAP_MS)).ok, true);
  const again = await limits.hold("s3", "m1", T0);
  assert.ok(again.ok);
  await again.release();
  assert.equal((await limits.hold("s3", "m1", T0 + 1)).ok, true);
});

test("lancement d'un appel : deux lancements simultanés du même salon, un seul passe", async () => {
  const slow: LimitStore<number> = { read: () => new Promise((r) => setTimeout(() => r(undefined), 5)), write: async () => undefined, drop: async () => undefined };
  const limits = launchLimits({ salons: slow, members: null });
  const [a, b] = await Promise.all([limits.hold("s1", "m1", T0), limits.hold("s1", "m2", T0)]);
  assert.deepEqual([a.ok, b.ok], [true, false]);
  const refused = launchLimits({ salons: slow, members: null });
  for (let i = 0; i < MEMBER_LAUNCHES; i++) assert.ok((await refused.hold(`s${i}`, "m1", T0 + i)).ok);
  assert.equal((await refused.hold("libre", "m1", T0 + 10)).ok, false);
  assert.equal((await refused.hold("libre", "m2", T0 + 11)).ok, true);
  const failing = launchLimits({ salons: { read: async () => Promise.reject(new Error("store down")), write: async () => undefined, drop: async () => undefined }, members: null });
  await assert.rejects(failing.hold("s1", "m1", T0), /store down/);
  await assert.rejects(failing.hold("s1", "m1", T0 + 1), /store down/);
});

test("lancement d'un appel : quelques-uns par membre et par heure, échecs compris", async () => {
  const limits = launchLimits({ salons: null, members: null });
  for (let i = 0; i < MEMBER_LAUNCHES; i++) {
    const hold = await limits.hold(`s${i}`, "m1", T0 + i);
    assert.ok(hold.ok);
    await hold.release();
  }
  const refused = await limits.hold("autre", "m1", T0 + 10);
  assert.equal(refused.ok, false);
  assert.equal(!refused.ok && refused.reason, "member");
  assert.equal((await limits.hold("autre", "m2", T0 + 10)).ok, true);
  assert.equal((await limits.hold("encore", "m1", T0 + MEMBER_WINDOW_MS)).ok, true);
});

test("lancement d'un appel : un autre serveur voit le salon tenu et le compte du membre", async () => {
  const salons = store<number>();
  const members = store<{ n: number; until: number }>();
  const here = launchLimits({ salons, members });
  const there = launchLimits({ salons, members });
  const hold = await here.hold("s1", "m1", T0);
  assert.ok(hold.ok);
  const seen = await there.hold("s1", "m2", T0 + 5000);
  assert.equal(!seen.ok && seen.reason, "salon");
  await hold.release();
  assert.equal(salons.data.size, 0);
  assert.equal((await there.hold("s1", "m2", T0 + 6000)).ok, true);
  for (let i = 1; i < MEMBER_LAUNCHES; i++) assert.ok((await here.hold(`a${i}`, "m1", T0 + i)).ok);
  const counted = await there.hold("b", "m1", T0 + 100);
  assert.equal(!counted.ok && counted.reason, "member");
});

test("robot refusé par la limite de MeetStream : recréé une fois, une minute plus tard", async () => {
  const waited: number[] = [];
  const wait = async (ms: number) => void waited.push(ms);
  const busy = (e: unknown) => e === "busy";
  let calls = 0;
  assert.equal(await retryWhenBusy(async () => (++calls === 1 ? Promise.reject("busy") : "bot_1"), busy, wait), "bot_1");
  assert.deepEqual(waited, [BUSY_RETRY_MS]);
  assert.ok(BUSY_RETRY_MS > 60_000);
  await assert.rejects(retryWhenBusy(async () => Promise.reject("busy"), busy, wait), (e) => e === "busy");
  await assert.rejects(retryWhenBusy(async () => Promise.reject("refused"), busy, wait), (e) => e === "refused");
  assert.equal(waited.length, 2);
});
