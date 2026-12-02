import { describe, expect, it } from "vitest";
import {
  buildFreshness,
  documentFreshness,
  Finding,
  type SensorFindings,
  SensorResult,
} from "../../src/index.js";
import { repositoryOf } from "../fakes/repository-of.js";

const SCAN = repositoryOf({ "a.py": "ha", "b.py": "hb" }, ["a.py", "b.py"]);

function findingOn(id: string, files: string[]): Finding {
  return Finding.stored({
    id,
    kind: "k",
    severity: "warning",
    principle: "p",
    summary: id,
    files,
  });
}

function documentOf(
  findings: Finding[],
  inputs: Record<string, string> | undefined,
): SensorFindings {
  return {
    sensor: { name: "s", version: "1" },
    commit: "c",
    modified: false,
    settings: {},
    findings,
    ...(inputs === undefined ? {} : { inputs }),
  };
}

describe("SensorResult.split", () => {
  it("shows every finding when all the files they name are current", () => {
    const one = findingOn("one", ["a.py"]);
    const two = findingOn("two", ["b.py"]);
    const document = documentOf([one, two], { "a.py": "ha", "b.py": "hb" });

    const split = SensorResult.of(document).split(buildFreshness(SCAN, null));

    expect(split.shown.map((f) => f.id)).toEqual(["one", "two"]);
    expect(split.hidden).toEqual([]);
  });

  it("hides every finding when none of the files they name are current", () => {
    const one = findingOn("one", ["a.py"]);
    const two = findingOn("two", ["b.py"]);
    const document = documentOf([one, two], { "a.py": "old", "b.py": "old" });

    const split = SensorResult.of(document).split(buildFreshness(SCAN, null));

    expect(split.shown).toEqual([]);
    expect(split.hidden.map((f) => f.id)).toEqual(["one", "two"]);
  });

  it("partitions a mixed document in order", () => {
    const current = findingOn("current", ["a.py"]);
    const outOfDate = findingOn("out-of-date", ["b.py"]);
    const unnamed = findingOn("unnamed", []);
    const document = documentOf([current, outOfDate, unnamed], {
      "a.py": "ha",
      "b.py": "old",
    });

    const split = SensorResult.of(document).split(buildFreshness(SCAN, null));

    expect(split.shown.map((f) => f.id)).toEqual(["current", "unnamed"]);
    expect(split.hidden.map((f) => f.id)).toEqual(["out-of-date"]);
  });

  it("hides a finding naming no file on an invalid document", () => {
    const unnamed = findingOn("unnamed", []);
    const document = documentOf([unnamed], undefined);

    const split = SensorResult.of(document).split(buildFreshness(SCAN, null));

    expect(split.shown).toEqual([]);
    expect(split.hidden.map((f) => f.id)).toEqual(["unnamed"]);
  });
});

describe("SensorResult.freshness", () => {
  it("equals documentFreshness over the document for a matching, a different and no tests digest", () => {
    const document: SensorFindings = {
      ...documentOf([findingOn("one", ["a.py"])], {
        "a.py": "ha",
        "b.py": "old",
      }),
      tests: "t",
      suites: [],
    };
    const result = SensorResult.of(document);

    expect(result.freshness(SCAN, "t").current).toEqual(["a.py"]);

    for (const tests of ["t", "x", null]) {
      expect(result.freshness(SCAN, tests)).toEqual(
        documentFreshness(
          SCAN,
          { inputs: document.inputs, tests: document.tests },
          tests,
        ),
      );
    }
  });
});
