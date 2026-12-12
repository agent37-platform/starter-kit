import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { dropNewInProject, newInProject, placeNew } from "./new-in-project.ts";

const MARKS = { pinned: [], archived: [], projects: [{ id: "pr2", name: "Offre Prestige", color: "#8D68FA", space: "i|p" }], inProject: {} };

describe("new conversation in a project", () => {
  it("the next conversation created in the space goes in the project, once", () => {
    newInProject("i|p", "pr2", 1000);
    assert.deepEqual(placeNew(MARKS, "i|p", "i|p|s1", 2000)?.inProject, { "i|p|s1": "pr2" });
    assert.equal(placeNew(MARKS, "i|p", "i|p|s2", 3000), null);
  });

  it("another space, a dropped wish or ten minutes later: nothing moves", () => {
    newInProject("i|p", "pr2", 0);
    assert.equal(placeNew(MARKS, "i|q", "i|q|s1", 1), null);
    newInProject("i|p", "pr2", 0);
    dropNewInProject();
    assert.equal(placeNew(MARKS, "i|p", "i|p|s1", 1), null);
    newInProject("i|p", "pr2", 0);
    assert.equal(placeNew(MARKS, "i|p", "i|p|s1", 11 * 60_000), null);
  });
});
