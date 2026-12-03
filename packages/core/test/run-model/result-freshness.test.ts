import { describe, expect, it } from "vitest";
import {
  ResultFreshness,
  ResultSet,
  WorkOutFreshnessService,
} from "../../src/index.js";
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
      new WorkOutFreshnessService(entriesFor({ "a.py": "h1", "b.py": "h2" }))
        .freshness(structure, false)
        .view(),
    ).toEqual({ state: "current", outOfDate: [] });
    expect(
      new WorkOutFreshnessService(entriesFor({ "a.py": "h1", "b.py": "old" }))
        .freshness(structure, false)
        .view(),
    ).toEqual({ state: "stale", outOfDate: ["b.py"] });
    expect(
      new WorkOutFreshnessService([]).freshness(structure, false).view(),
    ).toEqual({
      state: "stale",
      outOfDate: ["a.py", "b.py"],
    });
    expect(ResultFreshness.checking().view().state).toBe("checking");
  });

  it("an_unreadable_structure_never_reads_as_current", () => {
    expect(
      new WorkOutFreshnessService(entriesFor({ "a.py": "h1", "b.py": "h2" }))
        .freshness(null, false)
        .view(),
    ).toEqual({ state: "stale", outOfDate: ["a.py", "b.py"] });
    expect(
      new WorkOutFreshnessService([]).freshness(null, false).view(),
    ).toEqual({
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

    expect(
      new WorkOutFreshnessService(entries)
        .freshness(structure, false, "t1")
        .view(),
    ).toEqual({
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

    expect(
      new WorkOutFreshnessService(entries)
        .freshness(structure, false, "t2")
        .view(),
    ).toEqual({
      state: "stale",
      outOfDate: ["a.py", "b.py"],
    });
  });

  it("an_added_file_turns_a_held_result_stale_and_the_null_structure_ignores_it", () => {
    const structure = structureOf({ "a.py": "h1" });
    const entries = entriesFor({ "a.py": "h1" });

    expect(
      new WorkOutFreshnessService(entries)
        .freshness(structure, false, "t1", [], [])
        .view().state,
    ).toBe("current");

    const stale = new WorkOutFreshnessService(entries)
      .freshness(structure, false, "t1", [], ["c.py"])
      .view();

    expect(stale.state).toBe("stale");
    expect(stale.outOfDate).toContain("c.py");
    expect(
      new WorkOutFreshnessService([])
        .freshness(null, false, null, [], ["c.py"])
        .view(),
    ).toEqual(
      new WorkOutFreshnessService([])
        .freshness(null, false, null, [], [])
        .view(),
    );
    expect(
      new WorkOutFreshnessService(entries)
        .freshness(null, false, null, [], ["c.py"])
        .view(),
    ).toEqual(
      new WorkOutFreshnessService(entries)
        .freshness(null, false, null, [], [])
        .view(),
    );
  });
});
