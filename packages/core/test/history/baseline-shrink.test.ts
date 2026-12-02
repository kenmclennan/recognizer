import { describe, expect, it } from "vitest";
import { Baseline, InvalidRequest } from "../../src/index.js";

const kept = { from: "a.ts", to: "b.ts", kind: "depends" };
const other = { from: "b.ts", to: "c.ts", kind: "depends" };
const stored = Baseline.stored("/r/.recognizer/baselines/violations.json", [
  kept,
  other,
]);

describe("Baseline", () => {
  it("shrinks to a subset of its entries", () => {
    expect(stored.shrunkTo([kept]).entries).toEqual([kept]);
    expect(stored.without([kept]).entries).toEqual([other]);
  });

  it("refuses to grow, naming the entry it would add", () => {
    const added = { from: "c.ts", to: "d.ts", kind: "depends" };

    expect(() => stored.shrunkTo([kept, added])).toThrow(InvalidRequest);
    expect(() => stored.shrunkTo([kept, added])).toThrow(
      "rule-violation:depends:c.ts->d.ts",
    );
  });

  it("is initialised only when no baseline exists yet", () => {
    const absent = Baseline.absent("/r/.recognizer/baselines/violations.json");

    expect(absent.initialisedWith([kept]).present).toBe(true);
    expect(() => stored.initialisedWith([kept])).toThrow(
      "baseline already exists",
    );
  });
});
