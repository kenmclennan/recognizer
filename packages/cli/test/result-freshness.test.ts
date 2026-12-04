import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  Repository,
  type SensorFindings,
  SensorResult,
  TestsDigest,
} from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { MeasureKey, Staleness } from "../src/index.js";
import { repositoryFrom } from "./repository-from.js";

const H0 = "0".repeat(64);
const H1 = "1".repeat(64);
const H2 = "2".repeat(64);
const T = "a".repeat(64);
const T2 = "b".repeat(64);

function scanOf(hashes: Record<string, string>): Repository {
  return repositoryFrom({
    modules: Object.keys(hashes).map((id) => ({ id, kind: "module" })),
    edges: [],
    foreign: [],
    files: Object.entries(hashes).map(([path, hash]) => ({ path, hash })),
  });
}

const SCAN = scanOf({ "a.py": H1, "b.py": H2 });

describe("the worked example", () => {
  it("counts 1 of 2 when b.py was edited", () => {
    const freshness = new Staleness(SCAN, TestsDigest.of(T));
    const measured = { inputs: { "a.py": H1, "b.py": H0 }, tests: T };

    expect(freshness.current(measured, "a.py")).toBe(true);
    expect(freshness.current(measured, "b.py")).toBe(false);
    expect(freshness.outOfDate(measured)).toEqual(["b.py"]);
    expect(freshness.recorded(measured)).toHaveLength(2);
  });

  it("counts 0 of 2 when every hash matches", () => {
    const measured = { inputs: { "a.py": H1, "b.py": H2 }, tests: T };

    expect(new Staleness(SCAN, TestsDigest.of(T)).outOfDate(measured)).toEqual(
      [],
    );
  });

  it("counts 2 of 2 when both files were edited", () => {
    const measured = { inputs: { "a.py": H0, "b.py": H0 }, tests: T };

    expect(new Staleness(SCAN, TestsDigest.of(T)).outOfDate(measured)).toEqual([
      "a.py",
      "b.py",
    ]);
  });

  it("counts 2 of 2 after a test edit though both file hashes match", () => {
    const measured = { inputs: { "a.py": H1, "b.py": H2 }, tests: T };

    expect(new Staleness(SCAN, TestsDigest.of(T2)).outOfDate(measured)).toEqual(
      ["a.py", "b.py"],
    );
  });
});

describe("Staleness", () => {
  it("treats a file with no inputs as out of date everywhere", () => {
    const freshness = new Staleness(SCAN, TestsDigest.of(T));

    expect(freshness.current({}, "a.py")).toBe(false);
    expect(freshness.valid({})).toBe(false);
    expect(freshness.outOfDate({})).toEqual(["a.py", "b.py"]);
  });

  it("is out of date when tests are recorded and the current hash is unknown", () => {
    const measured = { inputs: { "a.py": H1 }, tests: T };

    expect(
      new Staleness(SCAN, TestsDigest.NONE).current(measured, "a.py"),
    ).toBe(false);
  });

  it("is current when no tests are recorded whatever the current hash", () => {
    expect(
      new Staleness(SCAN, TestsDigest.NONE).current(
        { inputs: { "a.py": H1 } },
        "a.py",
      ),
    ).toBe(true);
  });

  it("counts a module no scan lists in neither side", () => {
    const measured = { inputs: { "a.py": H1, "gone.py": H1 } };

    expect(new Staleness(SCAN, TestsDigest.NONE).outOfDate(measured)).toEqual(
      [],
    );
    expect(new Staleness(SCAN, TestsDigest.NONE).recorded(measured)).toEqual([
      "a.py",
    ]);
  });

  it("has no current hash for a module without a file hash", () => {
    const scan = scanOf({ "a.py": H1 });
    const measured = { inputs: { "x.py": H1 } };

    expect(
      new Staleness(scan, TestsDigest.NONE).current(measured, "x.py"),
    ).toBe(false);
  });

  it("enables a group one short of all out of date and not at all", () => {
    const freshness = new Staleness(SCAN, TestsDigest.NONE);
    const some = { inputs: { "a.py": H1, "b.py": H0 } };
    const all = { inputs: { "a.py": H0, "b.py": H0 } };

    expect(freshness.outOfDate(some)).toHaveLength(
      freshness.recorded(some).length - 1,
    );
    expect(freshness.outOfDate(all)).toEqual(freshness.recorded(all));
  });

  it("finds a module's hash in any loaded scan", () => {
    const freshness = new Staleness(
      Repository.join([scanOf({ "a.py": H1 }), scanOf({ "c.ts": H2 })]),
      TestsDigest.NONE,
    );

    expect(freshness.current({ inputs: { "c.ts": H2 } }, "c.ts")).toBe(true);
  });

  it("resolves a member key to its module", () => {
    expect(new MeasureKey("a.py::f").module()).toBe("a.py");
    expect(new MeasureKey("a.py").module()).toBe("a.py");
  });
});

describe("the committed sample scan", () => {
  it("takes the scan's placeholder hash, never the file's disk hash", () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const path = join(
      resolve(here, "../../.."),
      "fixtures/mutation/sample/scan.python.json",
    );
    const scan = repositoryFrom(JSON.parse(readFileSync(path, "utf8")));
    const freshness = new Staleness(scan, TestsDigest.NONE);

    expect(
      freshness.current({ inputs: { "app/rules.py": H0 } }, "app/rules.py"),
    ).toBe(true);
    expect(
      freshness.current({ inputs: { "app/rules.py": H1 } }, "app/rules.py"),
    ).toBe(false);
  });
});

describe("SensorResult.split", () => {
  function record(id: string, modules: string[]) {
    return {
      id,
      kind: "x",
      severity: "warning" as const,
      principle: "p",
      summary: id,
      files: modules,
    };
  }

  const findings = [
    record("a", ["a.py"]),
    record("b", ["b.py"]),
    record("ab", ["a.py", "b.py"]),
    record("none", []),
  ];

  function documentOf(overrides: Record<string, unknown>) {
    return {
      sensor: { name: "s", version: "1" },
      commit: "c",
      modified: false,
      settings: {},
      findings,
      ...overrides,
    } as unknown as SensorFindings;
  }

  const ids = (records: { id: string }[]) => records.map((one) => one.id);

  it("splits current from hidden by the modules each finding names", () => {
    const split = SensorResult.of(
      documentOf({ inputs: { "a.py": H1, "b.py": H0 }, tests: T }),
    ).split(new Staleness(SCAN, TestsDigest.of(T)));

    expect(ids(split.shown)).toEqual(["a", "none"]);
    expect(ids(split.hidden)).toEqual(["b", "ab"]);
  });

  it("hides every finding when the tests hash differs", () => {
    const split = SensorResult.of(
      documentOf({ inputs: { "a.py": H1, "b.py": H0 }, tests: T }),
    ).split(new Staleness(SCAN, TestsDigest.of(T2)));

    expect(split.shown).toEqual([]);
    expect(split.hidden).toHaveLength(4);
  });

  it("hides every finding when the document has no inputs", () => {
    const split = SensorResult.of(documentOf({})).split(
      new Staleness(SCAN, TestsDigest.of(T)),
    );

    expect(split.shown).toEqual([]);
    expect(split.hidden).toHaveLength(4);
  });

  it("hides nothing when every input matches", () => {
    const split = SensorResult.of(
      documentOf({ inputs: { "a.py": H1, "b.py": H2 }, tests: T }),
    ).split(new Staleness(SCAN, TestsDigest.of(T)));

    expect(split.hidden).toEqual([]);
    expect(split.shown).toHaveLength(4);
  });
});
