import { describe, expect, it } from "vitest";
import { findingsDocumentOrderOf } from "../../src/domain/run/findings-document-order.js";

describe("findingsDocumentOrderOf", () => {
  it("puts structure first when it ran and was read", () => {
    const names = ["lint", "structure", "review"];

    expect(names[0]).not.toBe("structure");
    expect(findingsDocumentOrderOf({ structureRan: true, names })).toEqual([
      "structure",
      "lint",
      "review",
    ]);
  });

  it("leaves structure out when it did not run", () => {
    expect(
      findingsDocumentOrderOf({
        structureRan: false,
        names: ["lint", "structure", "review"],
      }),
    ).toEqual(["lint", "review"]);
  });

  it("gives the names unchanged when structure ran but was not read", () => {
    expect(
      findingsDocumentOrderOf({
        structureRan: true,
        names: ["lint", "review"],
      }),
    ).toEqual(["lint", "review"]);
  });

  it("gives nothing for no names", () => {
    expect(findingsDocumentOrderOf({ structureRan: true, names: [] })).toEqual(
      [],
    );
  });

  it("moves structure first among others and keeps the rest in order", () => {
    expect(
      findingsDocumentOrderOf({
        structureRan: true,
        names: ["a", "structure", "b", "c"],
      }),
    ).toEqual(["structure", "a", "b", "c"]);
  });

  it("lists a duplicated structure once", () => {
    expect(
      findingsDocumentOrderOf({
        structureRan: true,
        names: ["structure", "a", "structure"],
      }),
    ).toEqual(["structure", "a"]);
  });
});
