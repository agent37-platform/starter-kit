import assert from "node:assert/strict";
import { test } from "node:test";

import { cronField, dayPart, isFrequent, nextRun, occurrences, weekRows, weekLabel, weekStart } from "./routine-week.ts";

const MON = Date.UTC(2026, 11, 14); // lundi 14 décembre 2026

test("the week starts on Monday at midnight UTC", () => {
  assert.equal(weekStart(Date.UTC(2026, 11, 17, 15, 30)), MON);
  assert.equal(weekStart(Date.UTC(2026, 11, 20, 23, 59)), MON);
  assert.equal(weekStart(MON), MON);
});

test("cron fields: lists, ranges, steps", () => {
  assert.deepEqual([...cronField("1-5", 0, 6)!], [1, 2, 3, 4, 5]);
  assert.deepEqual([...cronField("*/15", 0, 59)!], [0, 15, 30, 45]);
  assert.deepEqual([...cronField("8,17", 0, 23)!], [8, 17]);
  assert.equal(cronField("x", 0, 59), null);
});

test("a routine every working day at 17 h runs five times", () => {
  const o = occurrences("0 17 * * 1-5", MON);
  assert.deepEqual(o.map((x) => x.day), [0, 1, 2, 3, 4]);
  assert.ok(o.every((x) => x.minute === 17 * 60));
});

test("Friday at 15 h, the 1st of the month, a one-off", () => {
  assert.deepEqual(occurrences("0 15 * * 5", MON), [{ day: 4, minute: 900 }]);
  assert.deepEqual(occurrences("0 9 1 * *", MON), []);
  assert.deepEqual(occurrences("0 9 1 * *", Date.UTC(2026, 11, 28)), [{ day: 4, minute: 540 }]); // vendredi 1er janvier
  assert.deepEqual(occurrences("2026-12-16T10:30:00+00:00", MON), [{ day: 2, minute: 630 }]);
  assert.deepEqual(occurrences("2026-12-23T10:30:00+00:00", MON), []);
  assert.deepEqual(occurrences("0 9 * * 7", MON), [{ day: 6, minute: 540 }]); // 7 = dimanche
});

test("an every-10-minutes routine is frequent", () => {
  assert.equal(isFrequent("*/10 * * * *"), true);
  assert.equal(isFrequent("0 8,17 * * *"), false);
  assert.equal(isFrequent("0 8,12,18 * * *"), true);
  assert.equal(isFrequent("every 30m"), true);
});

test("one row per routine and hour, days in a row joined, earliest first", () => {
  const runs = (item: string, cron: string) => occurrences(cron, MON).map((o) => ({ item, ...o }));
  const rows = weekRows([...runs("soir", "0 17 * * 1-5"), ...runs("veille", "0 9 * * 1,3"), ...runs("tot", "40 6 * * 1-5")]);
  assert.deepEqual(rows.map((r) => [r.item, r.minute, r.spans]), [
    ["tot", 400, [[0, 4]]],
    ["veille", 540, [[0, 0], [2, 2]]],
    ["soir", 1020, [[0, 4]]],
  ]);
  assert.deepEqual([400, 720, 1080].map(dayPart), ["Matin", "Après-midi", "Soir"]);
});

test("the next run after now", () => {
  const tue18 = Date.UTC(2026, 11, 15, 18);
  assert.equal(nextRun("0 17 * * 1-5", tue18), Date.UTC(2026, 11, 16, 17));
  assert.equal(nextRun("0 17 * * 2", tue18), Date.UTC(2026, 11, 22, 17));
  assert.equal(nextRun("0 9 1 * *", tue18), Date.UTC(2027, 0, 1, 9));
  assert.equal(nextRun("2027-03-01T09:00:00+00:00", tue18), Date.UTC(2027, 2, 1, 9));
  assert.equal(nextRun("illisible", tue18), null);
});

test("the week in words", () => {
  assert.equal(weekLabel(MON), "14 au 20 déc. 2026");
  assert.equal(weekLabel(Date.UTC(2026, 11, 28)), "28 déc. 2026 au 3 janv. 2027");
});

test("days by name, and a range that ends on Sunday as 7", () => {
  const monday = Date.UTC(2026, 11, 14);
  assert.deepEqual(occurrences("0 9 * * MON-FRI", monday).map((o) => o.day), [0, 1, 2, 3, 4]);
  assert.deepEqual(occurrences("0 9 * * 5-7", monday).map((o) => o.day), [4, 5, 6]);
  assert.deepEqual(occurrences("0 9 * * 7", monday).map((o) => o.day), [6]);
});
