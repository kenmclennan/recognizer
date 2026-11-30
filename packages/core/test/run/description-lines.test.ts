import { describe, expect, it } from "vitest";
import {
  type DescriptionLines,
  describedIn,
  descriptionsAfterEdits,
  staleIn,
} from "../../src/index.js";

const READ: DescriptionLines = {
  kind: "read",
  at: null,
  described: ["a", "b"],
  stale: ["b", "c"],
};

describe("describedIn", () => {
  it("counts the members of the modules", () => {
    expect(describedIn(READ, ["a", "b", "c", "d"])).toBe(2);
    expect(describedIn(READ, ["c"])).toBe(0);
  });

  it("is 0 when unread", () => {
    expect(describedIn({ kind: "unread" }, ["a"])).toBe(0);
  });
});

describe("staleIn", () => {
  it("returns the whole list for a null scope", () => {
    expect(staleIn(READ, null)).toEqual(["b", "c"]);
  });

  it("returns only the members of the scope, in scope order", () => {
    expect(staleIn(READ, ["c", "a", "b"])).toEqual(["c", "b"]);
  });

  it("returns it all when the scope is exactly the stale set", () => {
    expect(staleIn(READ, ["b", "c"])).toEqual(["b", "c"]);
  });

  it("is empty when unread", () => {
    expect(staleIn({ kind: "unread" }, null)).toEqual([]);
  });
});

describe("descriptionsAfterEdits", () => {
  it("an edited described file turns stale", () => {
    expect(descriptionsAfterEdits(READ, ["a"])).toEqual({
      ...READ,
      stale: ["b", "c", "a"],
    });
  });

  it("an edit to a file already stale or not described changes nothing", () => {
    expect(descriptionsAfterEdits(READ, ["b", "c", "z"])).toBe(READ);
  });

  it("no edits or unread lines come back unchanged", () => {
    expect(descriptionsAfterEdits(READ, [])).toBe(READ);
    expect(descriptionsAfterEdits({ kind: "unread" }, ["a"])).toEqual({
      kind: "unread",
    });
  });
});
