import { describe, expect, it } from "vitest";
import { AppSettingValues, StoredSection } from "../../src/index.js";

const MANIFEST = [
  { key: "model", scope: "machine", default: "haiku" },
  { key: "effort", scope: "machine", default: "low" },
];

describe("describerValues", () => {
  it("lets a stored key win and a default fill the others", () => {
    expect(
      StoredSection.of({ model: "opus" }).describerValues(MANIFEST),
    ).toEqual({
      model: "opus",
      effort: "low",
    });
  });

  it("leaves out a machine entry with no default and nothing stored", () => {
    expect(
      StoredSection.of({}).describerValues([
        { key: "mode", scope: "machine" },
        ...MANIFEST,
      ]),
    ).toEqual({ model: "haiku", effort: "low" });
  });

  it("ignores an entry with repository scope", () => {
    expect(
      StoredSection.of({}).describerValues([
        { key: "mode", scope: "repository", default: "x" },
        ...MANIFEST,
      ]),
    ).toEqual({ model: "haiku", effort: "low" });
  });

  it("validates every published key and surfaces the one that is wrong", () => {
    expect(
      AppSettingValues.machine().describingProblem({
        model: "opus",
        effort: 3,
        batch_size: 4,
      }),
    ).toBeNull();
    expect(AppSettingValues.machine().describingProblem({ model: "a b" })).toBe(
      "describing.model must be a non-empty name with no whitespace and no leading -",
    );
    expect(
      AppSettingValues.machine().describingProblem({ model: "x", mode: ["a"] }),
    ).toBe("describing.mode must be a string, a number or a true/false value");
  });
});
