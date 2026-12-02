import {
  InvalidRequest,
  RequestedSensors,
  SuiteSelection,
  type SuiteSelectionSensor,
} from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { InputError } from "../src/errors.js";
import {
  entryLine,
  parseScanArgs,
  phaseLine,
  summaryLine,
} from "../src/scan-phases.js";

function parseSuiteSelection(
  text: string,
  configured: readonly string[],
  sensors: readonly SuiteSelectionSensor[],
): Record<string, string[]> {
  let value: unknown;

  try {
    value = JSON.parse(text);
  } catch (error) {
    throw SuiteSelection.invalidJson((error as Error).message);
  }

  return SuiteSelection.of(value, configured, sensors).chosen;
}

describe("parseScanArgs", () => {
  it("takes no phase flag by default", () => {
    expect(parseScanArgs([])).toEqual({
      positionals: [],
      extract: false,
      describe: false,
      sense: null,
      json: false,
      by: undefined,
      ignoreRetiredConfig: false,
    });
  });

  it("a plain scan takes no analysis option", () => {
    expect(parseScanArgs([])).not.toHaveProperty("analysis");
    expect(() => parseScanArgs(["--skip-analysis"])).toThrow(
      "unknown option: --skip-analysis",
    );
  });

  it("reads --ignore-retired-config and refuses it with --describe or --sense", () => {
    expect(parseScanArgs(["--ignore-retired-config"]).ignoreRetiredConfig).toBe(
      true,
    );
    expect(() =>
      parseScanArgs(["--ignore-retired-config", "--describe"]),
    ).toThrow("--ignore-retired-config takes no --describe or --sense");
    expect(() =>
      parseScanArgs(["--sense", "all", "--ignore-retired-config"]),
    ).toThrow("--ignore-retired-config takes no --describe or --sense");
  });

  it("reads --describe alone and --describe=all", () => {
    expect(parseScanArgs(["--describe"]).describe).toBe("stale");
    expect(parseScanArgs(["--describe=all"]).describe).toBe("all");
  });

  it("leaves a word after --describe as the repository", () => {
    const options = parseScanArgs(["--describe", "all"]);

    expect(options.describe).toBe("stale");
    expect(options.positionals).toEqual(["all"]);
    expect(() => parseScanArgs(["--describe", "all", "x"])).toThrow(InputError);
  });

  it("refuses any other --describe value", () => {
    expect(() => parseScanArgs(["--describe=some"])).toThrow(InputError);
  });

  it("reads --sense all and a comma list, dropping repeats", () => {
    expect(parseScanArgs(["--sense", "all"]).sense).toBe("all");
    expect(parseScanArgs(["--sense", "a,b"]).sense).toEqual(["a", "b"]);
    expect(parseScanArgs(["--sense", "a,a"]).sense).toEqual(["a"]);
  });

  it("refuses --sense with no value and an empty name", () => {
    expect(() => parseScanArgs(["--sense"])).toThrow(InputError);
    expect(() => parseScanArgs(["--sense", "--json"])).toThrow(InputError);
    expect(() => parseScanArgs(["--sense", "a,"])).toThrow(InputError);
  });

  it("refuses --measure as an unknown option", () => {
    expect(() => parseScanArgs(["--measure", "all"])).toThrow(
      /unknown option: --measure/,
    );
  });

  it("reads --extract, --json, --by and one repository", () => {
    expect(
      parseScanArgs(["repo", "--extract", "--json", "--by", "ken"]),
    ).toMatchObject({
      positionals: ["repo"],
      extract: true,
      json: true,
      by: "ken",
    });
  });

  it("refuses an unknown flag", () => {
    expect(() => parseScanArgs(["--bogus"])).toThrow(InputError);
  });
});

describe("RequestedSensors.from", () => {
  const registered = [
    { name: "a", command: ["run-a"] },
    { name: "b", command: ["run-b"] },
  ];

  it("selects the named sensors in registered order", () => {
    expect(new RequestedSensors(["b", "a"]).from(registered)).toEqual(
      registered,
    );
    expect(new RequestedSensors("all").from(registered)).toEqual(registered);
  });

  it("names the unknown sensor and the registered ones, selecting none", () => {
    expect(() =>
      new RequestedSensors(["a", "nope", "b"]).from(registered),
    ).toThrow(/no such sensor: nope[\s\S]*registered sensors: a, b/);
  });

  it("makes all mean the registered sensors only", () => {
    expect(new RequestedSensors("all").from(registered)).toEqual(registered);
  });

  it("refuses all when no sensor is registered", () => {
    expect(() => new RequestedSensors("all").from([])).toThrow(
      "no sensors are registered: register one with recognizer plugin register <program|path>",
    );
  });
});

describe("event lines", () => {
  it("carries the languages on the extract run line in the order given", () => {
    const run = JSON.parse(
      phaseLine("extract", {
        state: "run",
        commit: "abc",
        reason: "forced",
        languages: ["rust", "python"],
      }),
    );

    expect(run.languages).toEqual(["rust", "python"]);
    expect(
      JSON.parse(phaseLine("extract", { state: "current", commit: "abc" })),
    ).not.toHaveProperty("languages");
  });

  it("builds the extract phase line for a run and for current scans", () => {
    expect(
      JSON.parse(
        phaseLine("extract", { state: "run", commit: "abc", reason: "forced" }),
      ),
    ).toEqual({
      event: "phase",
      phase: "extract",
      state: "run",
      commit: "abc",
      reason: "forced",
    });
    expect(
      JSON.parse(phaseLine("extract", { state: "current", commit: "abc" })),
    ).toEqual({
      event: "phase",
      phase: "extract",
      state: "current",
      commit: "abc",
    });
  });

  it("builds the phase line for describe and sense with a total", () => {
    expect(JSON.parse(phaseLine("sense", { total: 2 }))).toEqual({
      event: "phase",
      phase: "sense",
      total: 2,
    });
  });

  it("builds the entry line, one per line", () => {
    const line = entryLine("describe", {
      name: "orders",
      outcome: "failed",
      reason: "boom",
    });

    expect(line.endsWith("\n")).toBe(true);
    expect(JSON.parse(line)).toEqual({
      event: "entry",
      phase: "describe",
      name: "orders",
      outcome: "failed",
      reason: "boom",
    });
  });

  it("builds the summary line", () => {
    expect(
      JSON.parse(
        summaryLine({
          repository: "/r",
          commit: null,
          modified: null,
          exit: 1,
          phases: [
            { phase: "extract", entries: [{ name: "python", outcome: "ok" }] },
          ],
          removed: [],
          skipped: [],
          log: "20261102T123456789Z-scan",
        }),
      ),
    ).toEqual({
      event: "summary",
      repository: "/r",
      commit: null,
      modified: null,
      exit: 1,
      phases: [
        { phase: "extract", entries: [{ name: "python", outcome: "ok" }] },
      ],
      removed: [],
      skipped: [],
      log: "20261102T123456789Z-scan",
    });
  });
});

describe("parseScanArgs --suites", () => {
  it("reads the file, separate or inline", () => {
    expect(
      parseScanArgs(["--sense", "crap", "--suites", "s.json"]).suites,
    ).toBe("s.json");
    expect(parseScanArgs(["--sense", "crap", "--suites=s.json"]).suites).toBe(
      "s.json",
    );
  });

  it("needs a file and needs --sense or --describe", () => {
    expect(() => parseScanArgs(["--sense", "crap", "--suites"])).toThrow(
      /--suites needs a file/,
    );
    expect(() => parseScanArgs(["--suites", "s.json"])).toThrow(
      /--suites needs --sense/,
    );
  });
});

describe("SuiteSelection.of", () => {
  const configured = ["unit", "web"];
  const sensors = [
    { name: "crap", runsTests: true },
    { name: "mutation", runsTests: true },
    { name: "duplication", runsTests: false },
  ];

  it("parses per-sensor arrays and deduplicates", () => {
    expect(
      parseSuiteSelection(
        '{"crap":["unit","unit"],"mutation":["unit","web"]}',
        configured,
        sensors,
      ),
    ).toEqual({ crap: ["unit"], mutation: ["unit", "web"] });
  });

  it.each([
    ["malformed", "{", /not valid JSON/],
    ["not an object", "[]", /must be a JSON object/],
    ["an unselected sensor", '{"other":["unit"]}', /not selected/],
    [
      "a sensor that runs no tests",
      '{"duplication":["unit"]}',
      /runs no tests/,
    ],
    ["an empty array", '{"crap":[]}', /at least one suite/],
    ["an unknown suite", '{"crap":["nope"]}', /no such suite: nope/],
    ["a non-array", '{"crap":"unit"}', /array of non-empty suite names/],
  ])("refuses %s with an InputError", (_, text, message) => {
    expect(() => parseSuiteSelection(text, configured, sensors)).toThrow(
      InvalidRequest,
    );
    expect(() => parseSuiteSelection(text, configured, sensors)).toThrow(
      message,
    );
  });
});
