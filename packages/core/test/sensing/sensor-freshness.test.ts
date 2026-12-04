import { describe, expect, it } from "vitest";
import { SensorCoverage, Staleness, TestsDigest } from "../../src/index.js";
import { repositoryOf } from "../fakes/repository-of.js";

function stalenessOver(hashes: Record<string, string>, edited: string[] = []) {
  return new Staleness(repositoryOf(hashes, []), TestsDigest.NONE, edited);
}

function coverageOver(
  hashes: Record<string, string>,
  withFunctions: string[] = [],
  added: string[] = [],
) {
  return new SensorCoverage(
    repositoryOf(hashes, withFunctions),
    Object.keys(hashes),
    added,
  );
}

describe("Staleness over edited files", () => {
  it("an_edited_measured_file_is_out_of_date", () => {
    const staleness = stalenessOver({ a: "ha", b: "hb" }, ["a"]);

    expect(staleness.outOfDate({ inputs: { a: "ha", b: "hb" } })).toEqual([
      "a",
    ]);
  });

  it("an_edited_file_the_sensor_did_not_measure_is_ignored", () => {
    const staleness = stalenessOver({ a: "ha", b: "hb", c: "hc" }, ["c"]);

    expect(staleness.stale({ inputs: { a: "ha", b: "hb" } })).toBe(false);
  });

  it("a_scanned_repository_with_no_result_is_never_run", () => {
    expect(stalenessOver({ a: "ha", b: "hb" }).view(null)).toEqual({
      state: "never-run",
      outOfDate: [],
    });
  });

  it("an_unmeasured_file_does_not_make_a_result_stale", () => {
    const staleness = stalenessOver({ a: "ha", b: "hb" }, ["a"]);

    expect(staleness.view({ inputs: { a: "ha" } })).toEqual({
      state: "stale",
      outOfDate: ["a"],
    });
    expect(
      stalenessOver({ a: "ha", b: "hb" }).stale({ inputs: { a: "ha" } }),
    ).toBe(false);
  });

  it("a_path_that_shares_a_prefix_does_not_match", () => {
    const staleness = stalenessOver({ "a.ts": "h", "a.tsx": "h2" }, ["a.tsx"]);

    expect(staleness.stale({ inputs: { "a.ts": "h" } })).toBe(false);
  });
});

describe("SensorCoverage.gap", () => {
  it("a_scanned_repository_with_no_result_needs_every_scanned_file", () => {
    const coverage = coverageOver({ a: "ha", b: "hb" });

    expect(
      coverage.gap(null, stalenessOver({ a: "ha", b: "hb" }), false),
    ).toEqual(["a", "b"]);
    expect(coverage.neverRun(null)).toBe(false);
  });

  it("an_unscanned_repository_with_no_result_is_never_run", () => {
    expect(coverageOver({}).neverRun(null)).toBe(true);
  });

  it("one_edited_and_one_unmeasured_file_are_both_listed", () => {
    const coverage = coverageOver({ a: "ha", b: "hb" }, ["a", "b"]);
    const staleness = stalenessOver({ a: "ha", b: "hb" }, ["a"]);

    expect(coverage.gap({ inputs: { a: "ha" } }, staleness, true)).toEqual([
      "a",
      "b",
    ]);
  });

  it("an_added_file_is_in_the_gap_of_a_sensor_with_a_result", () => {
    const coverage = coverageOver({ a: "ha" }, [], ["n"]);

    expect(
      coverage.gap({ inputs: { a: "ha" } }, stalenessOver({ a: "ha" }), false),
    ).toEqual(["n"]);
  });

  it("an_added_file_is_in_the_gap_of_a_sensor_with_no_result", () => {
    const coverage = coverageOver({ a: "ha" }, [], ["n"]);

    expect(coverage.gap(null, stalenessOver({ a: "ha" }), false)).toEqual([
      "a",
      "n",
    ]);
  });

  it("an_added_file_does_not_turn_an_unscanned_repository_off_never_run", () => {
    expect(coverageOver({}, [], ["n"]).neverRun(null)).toBe(true);
  });

  it("one_added_one_edited_and_one_current_file_are_each_listed_once", () => {
    const coverage = coverageOver({ a: "ha", b: "hb" }, [], ["n"]);
    const staleness = stalenessOver({ a: "ha", b: "hb" }, ["a"]);

    expect(
      coverage.gap({ inputs: { a: "ha", b: "hb" } }, staleness, false),
    ).toEqual(["a", "n"]);
  });

  it("an_added_file_the_sensor_already_measured_is_not_in_the_gap", () => {
    const coverage = coverageOver({ a: "ha" }, [], ["n"]);

    expect(
      coverage.gap(
        { inputs: { a: "ha", n: "hn" } },
        stalenessOver({ a: "ha" }),
        false,
      ),
    ).toEqual([]);
  });

  it("a_path_that_shares_a_prefix_with_an_added_file_does_not_match", () => {
    const coverage = coverageOver({ "a.ts": "h" }, [], ["a.tsx"]);

    expect(
      coverage.gap(
        { inputs: { "a.ts": "h" } },
        stalenessOver({ "a.ts": "h" }),
        false,
      ),
    ).toEqual(["a.tsx"]);
  });
});
