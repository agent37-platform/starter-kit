import assert from "node:assert/strict";
import { test } from "node:test";

import { cronField, hoursShown, isFrequent, layoutWeek, occurrences, weekLabel, weekStart } from "./routine-week.ts";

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
});

test("blocks last until the next run, and two runs at once sit side by side", () => {
  const l = layoutWeek([
    { item: "a", day: 0, minute: 17 * 60 },
    { item: "b", day: 0, minute: 17 * 60 },
    { item: "c", day: 0, minute: 8 * 60 },
    { item: "d", day: 0, minute: 8 * 60 + 40 },
  ]);
  const by = Object.fromEntries(l.map((x) => [x.item, x]));
  assert.equal(by.c.end - by.c.start, 40);
  assert.equal(by.d.end - by.d.start, 60);
  assert.deepEqual([by.a.lane, by.b.lane, by.a.lanes], [0, 1, 2]);
  assert.equal(by.c.lanes, 1);
});

test("the grid widens to hold an early or late run", () => {
  assert.deepEqual(hoursShown([{ start: 6 * 60 + 40, end: 7 * 60 + 40 }]), [6, 20]);
  assert.deepEqual(hoursShown([{ start: 2 * 60, end: 3 * 60 }, { start: 21 * 60, end: 22 * 60 }]), [2, 22]);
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
