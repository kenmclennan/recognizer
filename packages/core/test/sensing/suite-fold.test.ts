import { describe, expect, it } from "vitest";
import {
  SuiteFold,
  type SuiteResult,
  type SuiteRunning,
  type SuiteStanding,
  SuiteStandings,
  SuiteSummary,
  SuitesBehind,
} from "../../src/index.js";

const MINUTE = 60000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const NOW = Date.parse("2026-11-12T12:00:00.000Z");

const ago = (ms: number) => new Date(NOW - ms).toISOString();
const ok = (name: string, ms: number): SuiteResult => ({
  name,
  status: "ok",
  ranAt: ago(ms),
});
const standingOf = (result: SuiteResult) =>
  (new SuiteStandings([result]).all() ?? [])[0] as SuiteStanding;
const behindOf = ({
  suites,
  ...rest
}: {
  suites: readonly { name: string; directory: string }[];
} & Parameters<SuitesBehind["counts"]>[0]) =>
  new SuitesBehind(suites).counts(rest);
const rowsOf = ({
  suites,
  results,
  running,
  now,
  ...rest
}: ConstructorParameters<typeof SuiteFold>[0] &
  Parameters<SuiteFold["rows"]>[0]) =>
  new SuiteFold({ suites, results, running, now }).rows(rest);

describe("closed fold summary", () => {
  const summarize = (
    results: (SuiteResult | undefined)[],
    all = results.length,
    running: SuiteRunning | null = null,
  ) =>
    new SuiteSummary({
      all,
      results: results.map((one) =>
        one === undefined ? undefined : standingOf(one),
      ),
      running,
      now: NOW,
    }).value();

  it("reads none when no suite is ticked", () => {
    expect(summarize([], 3)).toEqual({ kind: "never", text: "none" });
  });

  it("reads the worst state: failed, then never, then partial, then the oldest age", () => {
    const failed: SuiteResult = {
      name: "web",
      status: "failed",
      ranAt: ago(MINUTE),
    };
    const partial: SuiteResult = {
      name: "integration",
      status: "partial",
      ranAt: ago(MINUTE),
      measured: 1,
      total: 2,
    };

    expect(summarize([ok("unit", HOUR), failed, undefined, partial])).toEqual({
      kind: "failed",
      text: "1 failed",
    });
    expect(summarize([ok("unit", HOUR), undefined, partial])).toEqual({
      kind: "never",
      text: "never",
    });
    expect(summarize([ok("unit", HOUR), partial])).toEqual({
      kind: "partial",
      text: "partial",
    });
    expect(
      summarize([ok("unit", 3 * HOUR), ok("integration", 2 * DAY)]),
    ).toEqual({ kind: "ok", text: "2d" });
  });

  it("prefixes ticked over all when only some suites are ticked", () => {
    expect(
      summarize([ok("unit", HOUR), ok("integration", 2 * HOUR)], 3),
    ).toEqual({ kind: "ok", text: "2/3 · 2h" });
  });

  it("reads the running suite, with the count for Mutation, while scanning", () => {
    expect(
      summarize([ok("unit", HOUR)], 3, {
        suite: "unit",
        done: null,
        total: null,
      }),
    ).toEqual({ kind: "running", text: "unit" });
    expect(
      summarize([ok("unit", HOUR)], 3, { suite: "unit", done: 11, total: 29 }),
    ).toEqual({ kind: "running", text: "unit 11/29" });
  });

  it("reads the stage when running with no counts", () => {
    expect(
      summarize([ok("unit", HOUR)], 1, {
        suite: "unit",
        done: null,
        total: null,
        stage: "compiling",
      }).text,
    ).toBe("compiling");
  });

  it("reads running when the running suite has no name and no stage", () => {
    expect(
      summarize([ok("unit", HOUR)], 1, { suite: "", done: null, total: null })
        .text,
    ).toBe("running");
  });

  it("counts a ticked suite with no run time as now in the oldest age", () => {
    const undated: SuiteResult = { name: "web", status: "ok", ranAt: null };

    expect(summarize([ok("unit", 3 * HOUR), undated])).toEqual({
      kind: "ok",
      text: "3h",
    });
    expect(summarize([undated, undated]).text).toBe("now");
  });
});

describe("suite rows", () => {
  const suites = [
    { name: "unit", language: "ts" },
    { name: "integration", language: "py" },
    { name: "web", language: "rs" },
  ];
  const results = [
    standingOf(ok("unit", HOUR)),
    standingOf(ok("web", 2 * HOUR)),
  ];

  it("lists the suites in config order, one never-run row for a suite with no result", () => {
    const rows = rowsOf({
      sensor: "crap",
      suites,
      ticked: ["unit", "web"],
      results,
      running: null,
      locked: false,
      now: NOW,
      behind: new Map(),
    });

    expect(rows.length).toBeGreaterThan(0);
    expect(rows.map((one) => one.name)).toEqual(["unit", "integration", "web"]);
    expect(rows.map((one) => one.tag)).toEqual(["ts", "py", "rs"]);
    expect(rows.map((one) => one.ticked)).toEqual([true, false, true]);
    expect(rows.map((one) => one.state.kind)).toEqual(["ok", "never", "ok"]);
    expect(rows.every((one) => one.sensor === "crap")).toBe(true);
    expect(rows.every((one) => !one.disabled)).toBe(true);
  });

  it("disables every row while locked", () => {
    const rows = rowsOf({
      sensor: "crap",
      suites,
      ticked: [],
      results: undefined,
      running: null,
      locked: true,
      now: NOW,
      behind: new Map(),
    });

    expect(rows.length).toBe(3);
    expect(rows.every((one) => one.disabled)).toBe(true);
    expect(rows.every((one) => one.state.kind === "never")).toBe(true);
  });

  it("reads only the suite named by running as running", () => {
    const rows = rowsOf({
      sensor: "crap",
      suites,
      ticked: ["unit"],
      results,
      running: { suite: "integration", done: 1, total: 4 },
      locked: true,
      now: NOW,
      behind: new Map(),
    });

    expect(rows.map((one) => one.state.kind)).toEqual(["ok", "running", "ok"]);
    expect(rows[1]?.state.text).toBe("1/4");
  });
});

describe("ticked results", () => {
  const suites = [
    { name: "unit", language: "ts" },
    { name: "integration", language: "py" },
    { name: "web", language: "rs" },
  ];
  const results = [
    standingOf(ok("web", HOUR)),
    standingOf(ok("unit", 2 * HOUR)),
  ];

  it("returns standings for ticked suites in config order, undefined where there is none", () => {
    const ticked = new SuiteFold({
      suites,
      results,
      running: null,
      now: NOW,
    }).ticked(["web", "integration", "unit"]);

    expect(ticked).toEqual([results[1], undefined, results[0]]);
  });

  it("returns nothing when no suite is ticked", () => {
    expect(
      new SuiteFold({ suites, results, running: null, now: NOW }).ticked([]),
    ).toEqual([]);
  });
});

describe("suites behind", () => {
  const configured = [
    { name: "root", directory: "" },
    { name: "app", directory: "packages/app" },
  ];
  const files = ["a.ts", "packages/app/b.ts"];

  it("gives a file to the suite whose directory is the longest that contains it", () => {
    const behind = behindOf({
      suites: configured,
      files,
      recorded: files,
      current: [],
    });

    expect(behind.get("root")).toBe(1);
    expect(behind.get("app")).toBe(1);
  });

  it("treats an empty directory and a dot as covering every file", () => {
    const dot = [{ name: "all", directory: "." }];

    expect(
      behindOf({
        suites: dot,
        files,
        recorded: files,
        current: [],
      }).get("all"),
    ).toBe(2);
    expect(
      behindOf({
        suites: [configured[0] as never],
        files,
        recorded: files,
        current: [],
      }).get("root"),
    ).toBe(2);
  });

  it("counts only the files absent from current, never all or none of a mixed set", () => {
    const many = [
      "packages/app/b.ts",
      "packages/app/c.ts",
      "packages/app/d.ts",
    ];
    const behind = behindOf({
      suites: configured,
      files: many,
      recorded: many,
      current: new Set(["packages/app/b.ts"]),
    });

    expect(behind.get("app")).toBe(2);
    expect(behind.get("root")).toBe(0);
  });

  it("never counts a covered file the sensor did not record", () => {
    const behind = behindOf({
      suites: configured,
      files: ["a.ts", "packages/app/__init__.py", "packages/app/b.ts"],
      recorded: ["a.ts", "packages/app/b.ts"],
      current: ["a.ts", "packages/app/b.ts"],
    });

    expect(behind.get("root")).toBe(0);
    expect(behind.get("app")).toBe(0);
  });

  it("counts a recorded file that changed since", () => {
    const behind = behindOf({
      suites: configured,
      files: ["a.ts", "packages/app/__init__.py", "packages/app/b.ts"],
      recorded: ["a.ts", "packages/app/b.ts"],
      current: ["a.ts"],
    });

    expect(behind.get("root")).toBe(0);
    expect(behind.get("app")).toBe(1);
  });

  it("returns 0 for a suite covering nothing", () => {
    const behind = behindOf({
      suites: [{ name: "web", directory: "web" }],
      files,
      recorded: files,
      current: [],
    });

    expect(behind.get("web")).toBe(0);
  });

  it("covers a file whose path equals the directory, and ignores a trailing slash and a name that only shares a prefix", () => {
    const behind = behindOf({
      suites: [
        { name: "exact", directory: "packages/app/b.ts" },
        { name: "slashed", directory: "packages/app/" },
        { name: "prefix", directory: "packages/ap" },
      ],
      files: ["packages/app/b.ts"],
      recorded: files,
      current: [],
    });

    expect(behind.get("exact")).toBe(1);
    expect(behind.get("slashed")).toBe(0);
    expect(behind.get("prefix")).toBe(0);
  });

  it("carries stale on exactly the rows whose suite has covered files behind", () => {
    const rows = rowsOf({
      sensor: "crap",
      suites: [
        { name: "root", language: "ts" },
        { name: "app", language: "ts" },
      ],
      ticked: [],
      results: [standingOf(ok("root", HOUR)), standingOf(ok("app", HOUR))],
      running: null,
      locked: false,
      now: NOW,
      behind: new Map([["app", 2]]),
    });

    expect(rows.map((one) => one.state.kind)).toEqual(["ok", "stale"]);
    expect(rows[1]?.state.text).toBe("2 out of date");
  });
});

describe("suite fold", () => {
  const suites = [
    { name: "a", language: "python" },
    { name: "b", language: "python" },
  ];
  const fold = (over: Partial<Parameters<SuiteFold["fold"]>[0]> = {}) =>
    new SuiteFold({
      suites,
      results: [standingOf(ok("a", HOUR))],
      running: null,
      now: NOW,
    }).fold({
      ticked: ["a"],
      tests: [{ name: "a", directory: "src" }],
      files: ["src/x.py"],
      measured: true,
      freshness: { recorded: ["src/x.py"], current: [] },
      ...over,
    });

  it("summarises only the ticked suites against all of them", () => {
    const { summary } = fold();

    expect(summary).toEqual(
      new SuiteSummary({
        all: 2,
        results: [standingOf(ok("a", HOUR))],
        running: null,
        now: NOW,
      }).value(),
    );
    expect(summary.text.startsWith("1/2")).toBe(true);
  });

  it("counts no suite behind when the sensor has no measurement", () => {
    expect(fold({ measured: false }).behind.size).toBe(0);
  });

  it("counts no suite behind without freshness facts", () => {
    expect(fold({ freshness: undefined }).behind.size).toBe(0);
  });

  it("counts a recorded file not current against the suite that owns it", () => {
    expect(fold().behind.get("a")).toBe(1);
  });
});
