import { describe, expect, it } from "vitest";
import {
  buildFreshness,
  freshnessScope,
  sensorFreshness,
} from "../../src/index.js";
import { repositoryOf } from "../fakes/repository-of.js";

function scopeOver(
  hashes: Record<string, string>,
  edited: string[] = [],
  withFunctions: string[] = [],
  added: string[] = [],
) {
  const repository = repositoryOf(hashes, withFunctions);

  return freshnessScope(
    Object.keys(hashes),
    repository,
    buildFreshness(repository, null),
    edited,
    added,
  );
}

describe("sensorFreshness over edited files", () => {
  it("an_edited_measured_file_is_out_of_date", () => {
    const scope = scopeOver({ a: "ha", b: "hb" }, ["a"]);
    const result = sensorFreshness(
      scope,
      { inputs: { a: "ha", b: "hb" } },
      false,
    );

    expect(result.kind).toBe("known");
    expect(result).toEqual({ kind: "known", outOfDate: ["a"], missing: [] });
  });

  it("an_edited_file_the_sensor_did_not_measure_is_ignored", () => {
    const scope = scopeOver({ a: "ha", b: "hb", c: "hc" }, ["c"]);

    expect(
      sensorFreshness(scope, { inputs: { a: "ha", b: "hb" } }, false),
    ).toEqual({ kind: "known", outOfDate: [], missing: [] });
  });

  it("a_scanned_repository_with_no_result_is_stale_over_every_scanned_file", () => {
    const scope = scopeOver({ a: "ha", b: "hb" });

    expect(sensorFreshness(scope, null, false)).toEqual({
      kind: "known",
      outOfDate: ["a", "b"],
      missing: [],
    });
  });

  it("an_unscanned_repository_with_no_result_is_never_run", () => {
    expect(sensorFreshness(scopeOver({}), null, false)).toEqual({
      kind: "never-run",
    });
  });

  it("one_edited_and_one_unmeasured_file_are_both_listed", () => {
    const scope = scopeOver({ a: "ha", b: "hb" }, ["a"], ["a", "b"]);

    expect(sensorFreshness(scope, { inputs: { a: "ha" } }, true)).toEqual({
      kind: "known",
      outOfDate: ["a"],
      missing: ["b"],
    });
  });

  it("a_path_that_shares_a_prefix_does_not_match", () => {
    const scope = scopeOver({ "a.ts": "h", "a.tsx": "h2" }, ["a.tsx"]);

    expect(sensorFreshness(scope, { inputs: { "a.ts": "h" } }, false)).toEqual({
      kind: "known",
      outOfDate: [],
      missing: [],
    });
  });
});

describe("sensorFreshness over added files", () => {
  it("an_added_file_is_missing_for_a_sensor_with_a_result", () => {
    const scope = scopeOver({ a: "ha" }, [], [], ["n"]);
    const result = sensorFreshness(scope, { inputs: { a: "ha" } }, false);

    expect(result).toEqual({ kind: "known", outOfDate: [], missing: ["n"] });
    expect(result.kind === "known" && result.missing.length).toBeGreaterThan(0);
  });

  it("an_added_file_is_out_of_date_for_a_sensor_with_no_result", () => {
    const scope = scopeOver({ a: "ha" }, [], [], ["n"]);

    expect(sensorFreshness(scope, null, false)).toEqual({
      kind: "known",
      outOfDate: ["a", "n"],
      missing: [],
    });
  });

  it("an_added_file_does_not_turn_an_unscanned_repository_off_never_run", () => {
    const scope = scopeOver({}, [], [], ["n"]);

    expect(sensorFreshness(scope, null, false)).toEqual({ kind: "never-run" });
  });

  it("one_added_one_edited_and_one_current_file_are_each_listed_once", () => {
    const scope = scopeOver({ a: "ha", b: "hb" }, ["a"], [], ["n"]);

    expect(
      sensorFreshness(scope, { inputs: { a: "ha", b: "hb" } }, false),
    ).toEqual({ kind: "known", outOfDate: ["a"], missing: ["n"] });
  });

  it("an_added_file_the_sensor_already_measured_is_not_missing", () => {
    const scope = scopeOver({ a: "ha" }, [], [], ["n"]);

    expect(
      sensorFreshness(scope, { inputs: { a: "ha", n: "hn" } }, false),
    ).toEqual({ kind: "known", outOfDate: [], missing: [] });
  });

  it("a_path_that_shares_a_prefix_with_an_added_file_does_not_match", () => {
    const scope = scopeOver({ "a.ts": "h" }, [], [], ["a.tsx"]);
    const result = sensorFreshness(scope, { inputs: { "a.ts": "h" } }, false);

    expect(result).toEqual({
      kind: "known",
      outOfDate: [],
      missing: ["a.tsx"],
    });
  });
});
