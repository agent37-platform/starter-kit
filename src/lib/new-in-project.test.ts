import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { placeIn, type ChatMarks } from "./chat-marks.ts";
import { replayChanges } from "./marks-queue.ts";
import { dropNewInProject, newInProject, placeNew } from "./new-in-project.ts";

const PROJECT = { id: "pr2", name: "Offre Prestige", color: "#8D68FA", space: "i|p" };

describe("new conversation in a project", () => {
  it("the next conversation created in the space goes in the project, once", () => {
    newInProject("i|p", "pr2", 1000);
    assert.equal(placeNew("i|p", 2000), "pr2");
    assert.equal(placeNew("i|p", 3000), null);
  });

  it("another space, a dropped wish or ten minutes later: nothing moves", () => {
    newInProject("i|p", "pr2", 0);
    assert.equal(placeNew("i|q", 1), null);
    newInProject("i|p", "pr2", 0);
    dropNewInProject();
    assert.equal(placeNew("i|p", 1), null);
    newInProject("i|p", "pr2", 0);
    assert.equal(placeNew("i|p", 11 * 60_000), null);
  });

  it("placed on the account's latest copy: a pin and a project made meanwhile on another computer stay", () => {
    const account: ChatMarks = {
      pinned: ["i|p|other"],
      archived: [],
      projects: [PROJECT, { id: "pr3", name: "Autre", color: "#000", space: "i|p" }],
      inProject: { "i|p|old": "pr3" },
    };
    const next = replayChanges<ChatMarks>(account, [(m) => placeIn(m, "i|p|s1", "pr2")]);
    assert.deepEqual(next.pinned, ["i|p|other"]);
    assert.equal(next.projects?.length, 2);
    assert.deepEqual(next.inProject, { "i|p|old": "pr3", "i|p|s1": "pr2" });
  });
});
