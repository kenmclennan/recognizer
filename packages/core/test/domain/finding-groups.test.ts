import { describe, expect, it } from "vitest";
import { CORE_FINDING_GROUPS, findingGroupKey } from "../../src/index.js";

describe("core finding groups", () => {
  it("gives an owner to the duplication group only", () => {
    const owned = CORE_FINDING_GROUPS.filter((one) => one.owner !== undefined);

    expect(owned.map((one) => one.key)).toEqual(["kind:duplication"]);
    expect(owned[0]?.owner).toBe("duplication");
  });

  it("has the structure sensor's eight unique keys and names with plain help sentences", () => {
    expect(CORE_FINDING_GROUPS.map((one) => one.key)).toEqual([
      "kind:rule-violation",
      "kind:cycle",
      "kind:orphan",
      "kind:unused_exports",
      "kind:private_imports",
      "kind:long_function",
      "kind:complexity",
      "kind:duplication",
    ]);
    expect(new Set(CORE_FINDING_GROUPS.map((one) => one.name)).size).toBe(8);

    for (const one of CORE_FINDING_GROUPS) {
      expect(one.name).not.toBe("");
      expect(one.means).toMatch(/^[A-Z].*\.$/);
      expect(one.todo).toMatch(/^[A-Z].*\.$/);
      expect(`${one.means}${one.todo}`).not.toMatch(/[<>]/);
    }
  });

  it("names the principle's source once in the long-function and private-imports popovers", () => {
    const means = (key: string) =>
      CORE_FINDING_GROUPS.find((one) => one.key === key)?.means ?? "";
    const count = (text: string, part: string) => text.split(part).length - 1;

    expect(count(means("kind:long_function"), "Clean Code")).toBe(1);
    expect(count(means("kind:complexity"), "McCabe")).toBe(1);
    expect(count(means("kind:private_imports"), "Parnas")).toBe(1);
  });

  it("names no language in any group text", () => {
    const language =
      /(?<![\w-])(typescript|kotlin|python|rust|csharp|c#|claude)(?![\w-])/i;

    expect(CORE_FINDING_GROUPS).toHaveLength(8);

    for (const one of CORE_FINDING_GROUPS) {
      expect(`${one.name} ${one.means} ${one.todo}`).not.toMatch(language);
    }
  });
});

describe("findingGroupKey", () => {
  it.each([
    ["crap", "kind:crap"],
    ["mutation", "kind:mutation"],
    ["other.<metric>", "kind:other"],
    ["a.b.<c>.d", "kind:a.b"],
    ["<x>", "kind:"],
  ])("reads %s as %s", (pattern, key) => {
    expect(findingGroupKey(pattern)).toBe(key);
  });
});
