import { describe, expect, it } from "vitest";
import { HeldResults, ResultSet, Staleness } from "../../src/index.js";
import { reportedResult, structureOf } from "./support.js";

const AT = { commit: "c0ffee", modified: false };

function entriesFor(inputs: Record<string, string> | null) {
  return ResultSet.empty()
    .reported("tally", AT, reportedResult({ inputs }))
    .of("tally");
}

describe("result freshness", () => {
  it("current_stale_unmeasured_and_checking", () => {
    const structure = structureOf({ "a.py": "h1", "b.py": "h2" });

    expect(
      new HeldResults(entriesFor({ "a.py": "h1", "b.py": "h2" })).freshness(
        structure,
        null,
      ),
    ).toEqual({ state: "current", outOfDate: [] });
    expect(
      new HeldResults(entriesFor({ "a.py": "h1", "b.py": "old" })).freshness(
        structure,
        null,
      ),
    ).toEqual({ state: "stale", outOfDate: ["b.py"] });
    expect(new HeldResults([]).freshness(structure, null)).toEqual({
      state: "never-run",
      outOfDate: [],
    });
    expect(Staleness.checking().state).toBe("checking");
  });

  it("an_unreadable_structure_never_reads_as_current", () => {
    expect(
      new HeldResults(entriesFor({ "a.py": "h1", "b.py": "h2" })).freshness(
        null,
        null,
      ),
    ).toEqual({ state: "stale", outOfDate: ["a.py", "b.py"] });
    expect(new HeldResults([]).freshness(null, null)).toEqual({
      state: "never-run",
      outOfDate: [],
    });
  });

  it("a_result_whose_tests_digest_equals_the_current_digest_exactly_is_current", () => {
    const structure = structureOf({ "a.py": "h1" });
    const entries = ResultSet.empty()
      .reported(
        "tally",
        AT,
        reportedResult({ inputs: { "a.py": "h1" }, testsDigest: "t1" }),
      )
      .of("tally");

    expect(new HeldResults(entries).freshness(structure, "t1")).toEqual({
      state: "current",
      outOfDate: [],
    });
  });

  it("one_changed_test_file_makes_it_stale_naming_the_inputs_it_cannot_confirm", () => {
    const structure = structureOf({ "a.py": "h1", "b.py": "h2" });
    const entries = ResultSet.empty()
      .reported(
        "tally",
        AT,
        reportedResult({
          inputs: { "a.py": "h1", "b.py": "h2" },
          testsDigest: "t1",
        }),
      )
      .of("tally");

    expect(new HeldResults(entries).freshness(structure, "t2")).toEqual({
      state: "stale",
      outOfDate: ["a.py", "b.py"],
    });
  });

  it("an_added_file_the_sensor_never_measured_leaves_a_held_result_current", () => {
    const structure = structureOf({ "a.py": "h1", "c.py": "h3" });
    const entries = entriesFor({ "a.py": "h1" });

    expect(new HeldResults(entries).freshness(structure, "t1")).toEqual({
      state: "current",
      outOfDate: [],
    });
  });

  it("an_edited_file_the_sensor_measured_makes_it_stale_and_one_it_never_measured_does_not", () => {
    const structure = structureOf({ "a.py": "h1", "c.py": "h3" });
    const entries = entriesFor({ "a.py": "h1" });

    expect(
      new HeldResults(entries).freshness(structure, "t1", ["a.py"]),
    ).toEqual({ state: "stale", outOfDate: ["a.py"] });
    expect(
      new HeldResults(entries).freshness(structure, "t1", ["c.py"]),
    ).toEqual({ state: "current", outOfDate: [] });
  });
});
