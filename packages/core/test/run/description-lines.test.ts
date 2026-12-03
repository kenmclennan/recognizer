import { describe, expect, it } from "vitest";
import {
  DescriptionLineRules,
  type DescriptionLines,
} from "../../src/index.js";

const READ: DescriptionLines = {
  kind: "read",
  at: null,
  described: ["a", "b"],
  stale: ["b", "c"],
};

describe("describedIn", () => {
  it("counts the members of the modules", () => {
    expect(
      DescriptionLineRules.of(READ).describedIn(["a", "b", "c", "d"]),
    ).toBe(2);
    expect(DescriptionLineRules.of(READ).describedIn(["c"])).toBe(0);
  });

  it("is 0 when unread", () => {
    expect(DescriptionLineRules.of({ kind: "unread" }).describedIn(["a"])).toBe(
      0,
    );
  });
});

describe("staleIn", () => {
  it("returns the whole list for a null scope", () => {
    expect(DescriptionLineRules.of(READ).staleIn(null)).toEqual(["b", "c"]);
  });

  it("returns only the members of the scope, in scope order", () => {
    expect(DescriptionLineRules.of(READ).staleIn(["c", "a", "b"])).toEqual([
      "c",
      "b",
    ]);
  });

  it("returns it all when the scope is exactly the stale set", () => {
    expect(DescriptionLineRules.of(READ).staleIn(["b", "c"])).toEqual([
      "b",
      "c",
    ]);
  });

  it("is empty when unread", () => {
    expect(DescriptionLineRules.of({ kind: "unread" }).staleIn(null)).toEqual(
      [],
    );
  });
});

describe("descriptionsAfterEdits", () => {
  it("an edited described file turns stale", () => {
    expect(DescriptionLineRules.of(READ).afterEdits(["a"])).toEqual({
      ...READ,
      stale: ["b", "c", "a"],
    });
  });

  it("an edit to a file already stale or not described changes nothing", () => {
    expect(DescriptionLineRules.of(READ).afterEdits(["b", "c", "z"])).toBe(
      READ,
    );
  });

  it("no edits or unread lines come back unchanged", () => {
    expect(DescriptionLineRules.of(READ).afterEdits([])).toBe(READ);
    expect(
      DescriptionLineRules.of({ kind: "unread" }).afterEdits(["a"]),
    ).toEqual({
      kind: "unread",
    });
  });
});
