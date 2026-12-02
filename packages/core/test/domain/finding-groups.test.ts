import { describe, expect, it } from "vitest";
import { findingGroupKey } from "../../src/index.js";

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
