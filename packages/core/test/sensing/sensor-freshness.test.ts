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
) {
  const repository = repositoryOf(hashes, withFunctions);

  return freshnessScope(
    Object.keys(hashes),
    repository,
    buildFreshness(repository, null),
    edited,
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
