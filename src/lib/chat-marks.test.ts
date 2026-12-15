import assert from "node:assert/strict";
import { test } from "node:test";

import { NO_MARKS, addProject, arrange, arrangeWithProjects, editProject, keepLocalProjects, movePinned, onlyHereMarks, parseMarks, placeIn, removeProject, setMark, withHere } from "./chat-marks.ts";
import { marksQueue } from "./marks-queue.ts";
import type { ChatMarks } from "./chat-marks.ts";

test("pinning and archiving exclude each other", () => {
  let m = setMark(NO_MARKS, "a", "pinned", true);
  m = setMark(m, "a", "archived", true);
  assert.deepEqual(m, { pinned: [], archived: ["a"] });
  m = setMark(m, "a", "pinned", true);
  assert.deepEqual(m, { pinned: ["a"], archived: [] });
});

test("archived rows leave the list, pinned ones head it, last pinned first", () => {
  let m = setMark(NO_MARKS, "b", "pinned", true);
  m = setMark(m, "c", "pinned", true);
  m = setMark(m, "d", "archived", true);
  const { pinned, rest } = arrange(["a", "b", "c", "d"], (k) => k, m);
  assert.deepEqual(pinned, ["c", "b"]);
  assert.deepEqual(rest, ["a"]);
});

test("a broken storage reads as no marks", () => {
  assert.deepEqual(parseMarks("{"), NO_MARKS);
  assert.deepEqual(parseMarks(null), NO_MARKS);
  assert.deepEqual(parseMarks('{"pinned":["x",3]}'), { pinned: ["x"], archived: [] });
});

test("a project groups an expert's conversations, out of the pinned and the dates", () => {
  const space = "i1|unifood__djeneba";
  let m = setMark(NO_MARKS, `${space}|b`, "pinned", true);
  m = setMark(m, `${space}|c`, "pinned", true);
  const made = addProject(m, space, "  SACRI  ", "p1")!;
  assert.equal(made.project.name, "SACRI");
  m = placeIn(made.marks, `${space}|c`, "p1");
  m = placeIn(m, `${space}|a`, "p1");
  const keys = ["a", "b", "c", "d"].map((k) => `${space}|${k}`);
  const { projects, pinned, rest } = arrangeWithProjects(keys, (k) => k, m, space);
  assert.deepEqual(projects.map((p) => p.items), [[`${space}|c`, `${space}|a`]]);
  assert.deepEqual(pinned, [`${space}|b`]);
  assert.deepEqual(rest, [`${space}|d`]);
  // Another expert's rail does not see the project.
  assert.equal(arrangeWithProjects(keys, (k) => k, m, "i1|unifood__fatima").projects.length, 0);
});

test("pinning keeps the projects; removing a project frees its conversations", () => {
  const made = addProject(NO_MARKS, "s", "Réunions", "p1")!;
  let m = placeIn(made.marks, "s|a", "p1");
  m = setMark(m, "s|a", "pinned", true);
  assert.equal(m.inProject?.["s|a"], "p1");
  assert.equal(m.projects?.length, 1);
  m = removeProject(m, "p1");
  assert.deepEqual(m.projects, []);
  assert.deepEqual(m.inProject, {});
  assert.deepEqual(m.pinned, ["s|a"]);
});

test("project names, colours and the stored copy are checked", () => {
  assert.equal(addProject(NO_MARKS, "s", "   ", "p1"), null);
  const a = addProject(NO_MARKS, "s", "A", "p1")!;
  const b = addProject(a.marks, "s", "B", "p2")!;
  assert.notEqual(a.project.color, b.project.color);
  const m = editProject(b.marks, "p1", { name: "", color: "#000000" });
  assert.equal(m.projects?.[0].name, "A");
  assert.equal(m.projects?.[0].color, a.project.color);
  const parsed = parseMarks(JSON.stringify({ pinned: [], archived: [], projects: [{ id: "p1", name: "X", color: "red", space: "s" }, { id: 3 }], inProject: { "s|a": "p1", "s|b": "gone" } }));
  assert.equal(parsed.projects?.length, 1);
  assert.equal(parsed.projects?.[0].color, "#E4765A");
  assert.deepEqual(parsed.inProject, { "s|a": "p1" });
  assert.equal(placeIn(parsed, "s|c", "gone").inProject?.["s|c"], undefined);
});

test("a server copy without projects keeps the browser's", () => {
  const local = placeIn(addProject(NO_MARKS, "s", "A", "p1")!.marks, "s|a", "p1");
  const server = { pinned: ["s|z"], archived: [] };
  assert.deepEqual(keepLocalProjects(server, local), { pinned: ["s|z"], archived: [], projects: local.projects, inProject: local.inProject });
  assert.deepEqual(keepLocalProjects({ ...server, projects: [] }, local).projects, []);
});

test("movePinned: a dragged pin moves among the shown ones, the others keep their slot", () => {
  // x1 belongs to another expert, h is hidden in a project: neither moves.
  const marks = { ...NO_MARKS, pinned: ["a", "x1", "b", "h", "c", "d"] };
  const shown = ["a", "b", "c", "d"];
  assert.deepEqual(movePinned(marks, shown, "d", "a").pinned, ["d", "x1", "a", "h", "b", "c"]);
  assert.deepEqual(movePinned(marks, shown, "a", "c").pinned, ["b", "x1", "c", "h", "a", "d"]);
  const rows = arrange(["a", "b", "c", "d"], (r) => r, movePinned(marks, shown, "b", "d"));
  assert.deepEqual(rows.pinned, ["a", "c", "d", "b"]);
  assert.equal(movePinned(marks, shown, "a", "a"), marks);
  assert.equal(movePinned(marks, shown, "zz", "a"), marks);
});

test("a project made again on the account's copy is not added twice, and keeps its conversation", () => {
  const first = addProject(NO_MARKS, "s", "Rachat", "p1");
  assert.ok(first);
  const again = addProject(first.marks, "s", "Rachat", "p1");
  assert.ok(again);
  assert.equal(again.marks.projects?.length, 1);
  assert.equal(placeIn(again.marks, "k", again.project.id).inProject?.k, "p1");
});

test("onlyHereMarks: projects or Updates this browser alone holds are sent up once", () => {
  const local: ChatMarks = { pinned: [], archived: [], projects: [{ id: "p", name: "A", color: "#E4765A", space: "s" }], inProject: {}, dug: ["u"] };
  assert.equal(onlyHereMarks({ pinned: [], archived: [] }, local), true);
  assert.equal(onlyHereMarks({ pinned: [], archived: [], projects: [{ id: "p", name: "A", color: "#E4765A", space: "s" }], inProject: {}, dug: ["u"] }, local), false);
  assert.equal(onlyHereMarks({ pinned: [], archived: [] }, { pinned: ["k"], archived: [] }), false);
  assert.equal(onlyHereMarks(null, { pinned: [], archived: [], later: ["x"] }), true);
});

test("onlyHereMarks: a project or an Updates choice the account's copy lacks is still this browser's own", () => {
  const p = { id: "p2", name: "B", color: "#E4765A", space: "s" };
  const account: ChatMarks = { pinned: [], archived: [], projects: [{ ...p, id: "p1" }], dug: ["u1"], later: [] };
  assert.equal(onlyHereMarks(account, { pinned: [], archived: [], projects: [p] }), true);
  assert.equal(onlyHereMarks(account, { pinned: [], archived: [], dug: ["u2"] }), true);
  assert.equal(onlyHereMarks(account, { pinned: [], archived: [], projects: [{ ...p, id: "p1" }], dug: ["u1"] }), false);
});

test("withHere: the account's copy keeps its own, and gains this browser's projects, their conversations and Updates choices", () => {
  const p = (id: string) => ({ id, name: id, color: "#E4765A", space: "s" });
  const account: ChatMarks = { pinned: ["k"], archived: [], projects: [p("p1")], inProject: { a: "p1" }, dug: ["u1"], later: ["u3"] };
  const here: ChatMarks = { pinned: [], archived: [], projects: [p("p1"), p("p2")], inProject: { a: "p2", b: "p2", c: "gone" }, dug: ["u3", "u2"], later: ["u1"] };
  assert.deepEqual(withHere(account, here), {
    pinned: ["k"], archived: [], projects: [p("p1"), p("p2")], inProject: { a: "p1", b: "p2" }, dug: ["u1", "u3", "u2"], later: [],
  });
  assert.equal(withHere(account, { pinned: [], archived: [], dug: Array.from({ length: 600 }, (_, i) => `d${String(i)}`) }).dug?.length, 500);
});

test("two browsers with their own projects: both reach the account, one load after the other", async () => {
  const p = (id: string) => ({ id, name: id, color: "#E4765A", space: "s" });
  let account: ChatMarks = { pinned: [], archived: [] };
  const browser = (projects: ChatMarks["projects"]) => {
    let local: ChatMarks = { pinned: [], archived: [], projects, inProject: {} };
    const q = marksQueue<ChatMarks>({
      read: async () => parseMarks(JSON.stringify(account)),
      write: async (v) => ((account = parseMarks(JSON.stringify(v))), true),
      local: () => local,
      store: (v) => (local = v),
      merge: keepLocalProjects,
    });
    return async () => {
      const here = local;
      local = keepLocalProjects(parseMarks(JSON.stringify(account)), here);
      if (onlyHereMarks(account, here)) q.change((m) => withHere(m, here));
      await q.settled();
    };
  };
  const a = browser([p("pa")]);
  const b = browser([p("pb")]);
  await a();
  await b();
  assert.deepEqual(account.projects?.map((x) => x.id), ["pa", "pb"]);
});
