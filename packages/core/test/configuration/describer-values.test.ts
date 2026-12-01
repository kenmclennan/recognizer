import { describe, expect, it } from "vitest";
import { describerValues, describingProblem } from "../../src/index.js";

const MANIFEST = [
  { key: "model", scope: "machine", default: "haiku" },
  { key: "effort", scope: "machine", default: "low" },
];

describe("describerValues", () => {
  it("lets a stored key win and a default fill the others", () => {
    expect(describerValues({ model: "opus" }, MANIFEST)).toEqual({
      model: "opus",
      effort: "low",
    });
  });

  it("leaves out a machine entry with no default and nothing stored", () => {
    expect(
      describerValues({}, [{ key: "mode", scope: "machine" }, ...MANIFEST]),
    ).toEqual({ model: "haiku", effort: "low" });
  });

  it("ignores an entry with repository scope", () => {
    expect(
      describerValues({}, [
        { key: "mode", scope: "repository", default: "x" },
        ...MANIFEST,
      ]),
    ).toEqual({ model: "haiku", effort: "low" });
  });

  it("validates every published key and surfaces the one that is wrong", () => {
    expect(
      describingProblem({ model: "opus", effort: 3, batch_size: 4 }),
    ).toBeNull();
    expect(describingProblem({ model: "a b" })).toBe(
      "describing.model must be a non-empty name with no whitespace and no leading -",
    );
    expect(describingProblem({ model: "x", mode: ["a"] })).toBe(
      "describing.mode must be a string, a number or a true/false value",
    );
  });
});
