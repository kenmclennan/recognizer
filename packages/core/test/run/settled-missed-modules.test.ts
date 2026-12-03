import { describe, expect, it } from "vitest";
import {
  type LiveRowFacts,
  type MissedModules,
  SettledMissedModules,
} from "../../src/index.js";

const MISSED: MissedModules[] = [
  { sensor: "mutation", reason: "excluded", modules: ["a.py"] },
  { sensor: "structure", reason: "unknown", modules: ["b.py"] },
];

function plugin(name: string, state: string) {
  return { name, phase: "sense", state };
}

function factsOf(over: Partial<LiveRowFacts> | { run: unknown }): LiveRowFacts {
  return { run: null, outcomes: {}, rows: {}, ...over } as LiveRowFacts;
}

describe("a row's missed modules", () => {
  it("keeps every entry when no row is running or failed", () => {
    expect(SettledMissedModules.of(factsOf({})).settled(MISSED)).toEqual(
      MISSED,
    );
  });

  it("drops an entry whose row failed in the last run", () => {
    const facts = factsOf({
      outcomes: {
        mutation: {
          failure: { reason: "boom", diagnosis: null },
          finishedAt: 1,
        },
      },
    });

    expect(SettledMissedModules.of(facts).settled(MISSED)).toEqual([MISSED[1]]);
  });

  it("drops an entry whose stored report failed", () => {
    expect(
      SettledMissedModules.of(
        factsOf({ rows: { mutation: "failed" } }),
      ).settled(MISSED),
    ).toEqual([MISSED[1]]);
  });

  it("drops an entry whose row is still running", () => {
    const facts = factsOf({
      run: { plugins: [plugin("structure", "running")] },
    });

    expect(SettledMissedModules.of(facts).settled(MISSED)).toEqual([MISSED[0]]);
  });

  it("drops an entry whose row is queued", () => {
    const facts = factsOf({
      run: { plugins: [plugin("mutation", "queued")] },
    });

    expect(SettledMissedModules.of(facts).settled(MISSED)).toEqual([MISSED[1]]);
  });

  it("drops an entry whose row failed in the current run", () => {
    const facts = factsOf({
      run: { plugins: [plugin("mutation", "failed")] },
    });

    expect(SettledMissedModules.of(facts).settled(MISSED)).toEqual([MISSED[1]]);
  });

  it("keeps an entry whose row finished in the current run", () => {
    const facts = factsOf({
      run: { plugins: [plugin("mutation", "finished")] },
    });

    expect(SettledMissedModules.of(facts).settled(MISSED)).toEqual(MISSED);
  });
});
