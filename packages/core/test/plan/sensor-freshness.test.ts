import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SensorCoverage, Staleness, TestsDigest } from "../../src/index.js";
import { repositoryFromFacts, repositoryOf } from "../fakes/repository-of.js";

const scanOf = repositoryOf;

const SCAN = scanOf({ "a.py": "ha", "b.py": "hb", "c.py": "hc" }, [
  "a.py",
  "b.py",
  "c.py",
]);
const MODULES = ["a.py", "b.py", "c.py"];
const FRESH = new Staleness(SCAN, TestsDigest.of("t1"));
const COVERAGE = new SensorCoverage(SCAN, MODULES);

describe("SensorCoverage.gap", () => {
  it("is never-run without a findings document on an unscanned repository", () => {
    const unscanned = new SensorCoverage(scanOf({}, []), MODULES);

    expect(unscanned.neverRun(null)).toBe(true);
    expect(unscanned.gap(null, FRESH, false)).toEqual(MODULES);
  });

  it("needs every file when the document has no inputs", () => {
    expect(FRESH.stale({})).toBe(true);
    expect(COVERAGE.gap({}, FRESH, false)).toEqual(MODULES);
  });

  it("marks every file out of date when the tests hash differs", () => {
    const measured = { inputs: { "a.py": "ha" }, tests: "other" };

    expect(FRESH.view(measured)).toEqual({
      state: "stale",
      outOfDate: MODULES,
    });
    expect(COVERAGE.gap(measured, FRESH, false)).toEqual(MODULES);
  });

  it("counts a changed hash as out of date", () => {
    const measured = { inputs: { "a.py": "ha", "b.py": "old" }, tests: "t1" };

    expect(FRESH.outOfDate(measured)).toEqual(["b.py"]);
    expect(COVERAGE.gap(measured, FRESH, false)).toEqual(["b.py"]);
  });

  it("does not count a file an unscoped sensor never listed", () => {
    const measured = { inputs: { "a.py": "ha" }, tests: "t1" };

    expect(FRESH.stale(measured)).toBe(false);
    expect(COVERAGE.gap(measured, FRESH, false)).toEqual([]);
  });

  it("puts a file with functions the scoped sensor never listed in its gap without staling it", () => {
    const measured = { inputs: { "a.py": "ha" }, tests: "t1" };

    expect(FRESH.stale(measured)).toBe(false);
    expect(COVERAGE.gap(measured, FRESH, true)).toEqual(["b.py", "c.py"]);
  });

  it("does not count a missing file that has no function", () => {
    const scan = scanOf({ "a.py": "ha", "b.py": "hb" }, ["a.py"]);
    const coverage = new SensorCoverage(scan, ["a.py", "b.py"]);
    const measured = { inputs: { "a.py": "ha" }, tests: "t1" };

    expect(
      coverage.gap(measured, new Staleness(scan, TestsDigest.of("t1")), true),
    ).toEqual([]);
  });

  it("splits the mixed case into out of date and missing", () => {
    const measured = {
      inputs: { "a.py": "ha", "b.py": "changed" },
      tests: "t1",
    };

    expect(FRESH.outOfDate(measured)).toEqual(["b.py"]);
    expect(COVERAGE.gap(measured, FRESH, true)).toEqual(["b.py", "c.py"]);
  });

  it("ignores a file no scan hashes", () => {
    const coverage = new SensorCoverage(SCAN, [...MODULES, "ghost.py"]);
    const measured = {
      inputs: { "a.py": "ha", "b.py": "hb", "c.py": "hc", "ghost.py": "x" },
      tests: "t1",
    };

    expect(FRESH.stale(measured)).toBe(false);
    expect(coverage.gap(measured, FRESH, true)).toEqual([]);
  });

  it("finds no missing file when a complete Mutation run lists every file with a function", () => {
    const measured = {
      inputs: { "a.py": "ha", "b.py": "hb", "c.py": "hc" },
      tests: "t1",
    };

    expect(COVERAGE.gap(measured, FRESH, true)).toEqual([]);
  });
});

describe("SensorCoverage.gap with an excluded file in inputs", () => {
  const scan = scanOf({ "a.py": "ha" }, ["a.py"]);
  const one = new SensorCoverage(scan, ["a.py"]);
  const staleness = new Staleness(scan, TestsDigest.of("t1"));

  it("is neither missing nor out of date while its hash is current", () => {
    const measured = { inputs: { "a.py": "ha" }, tests: "t1" };

    expect(staleness.stale(measured)).toBe(false);
    expect(one.gap(measured, staleness, true)).toEqual([]);
  });

  it("is out of date once its hash changed", () => {
    const measured = { inputs: { "a.py": "old" }, tests: "t1" };

    expect(staleness.outOfDate(measured)).toEqual(["a.py"]);
    expect(one.gap(measured, staleness, true)).toEqual(["a.py"]);
  });

  it("is missing when the document predates the change and lists no inputs", () => {
    const measured = { inputs: {}, tests: "t1" };

    expect(staleness.stale(measured)).toBe(false);
    expect(one.gap(measured, staleness, true)).toEqual(["a.py"]);
  });
});

const srcUrl = new URL("../../src/index.ts", import.meta.url).href;

describe("SensorCoverage.gap on committed content", () => {
  it("leaves no file of the committed Mutation sample counted missing when its inputs list every file with a function", () => {
    const scan = repositoryFromFacts(
      JSON.parse(
        readFileSync(
          new URL("../../../fixtures/mutation/sample/scan.python.json", srcUrl),
          "utf8",
        ),
      ),
      "python",
    );
    const modules = scan.files.map(({ path }) => path);
    const coverage = new SensorCoverage(scan, modules);
    const hashes = scan.scannedHashes();
    const inputs = Object.fromEntries(
      coverage.functionModules().map((id) => [id, hashes.get(id) as string]),
    );

    expect(
      coverage.gap(
        { inputs, tests: "t" },
        new Staleness(scan, TestsDigest.of("t")),
        true,
      ),
    ).toEqual([]);
  });
});
