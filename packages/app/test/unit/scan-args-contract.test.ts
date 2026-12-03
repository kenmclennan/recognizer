import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { TickedPhases } from "@recognizer/core";
import { parseScanArgs } from "recognizer";
import { describe, expect, it } from "vitest";
import type { FreshnessModel } from "../../src/freshness-text";
import { OPEN_RUN } from "../../src/scan-freshness";
import type { ScanPlan, ScanTicks } from "../../src/scan-panel-model";
import { disposeRoots } from "../app-harness";
import { plannedRun } from "../fixtures";
import { inProcessAppRoot } from "../in-process-root";
import {
  afterOpen,
  sampleFiles,
  sensorsOf,
  settledRun,
} from "../rescan-support";

const FOLDER = "/work/repo";
const SUITES_FILE = "/work/repo/.recognizer/cache/scan-suites-w-1.json";

function argsFor(plan: ScanPlan): string[] {
  const args = ["scan", FOLDER, "--json"];

  if (plan.describe) {
    args.push(plan.describeAll ? "--describe=all" : "--describe");
  }

  if (plan.sense.length > 0) {
    args.push("--sense", plan.sense.join(","));
  }

  if (plan.suites !== undefined) {
    args.push("--suites", SUITES_FILE);
  }

  return args.slice(2);
}

const MODEL = {
  rows: [],
  gaps: new Map<string, string[]>(),
  update: [],
  action: { primary: { label: "Up to date" } },
} as unknown as FreshnessModel;

const ROWS = [
  { name: "structure", runsTests: false, scoped: false },
  { name: "crap", runsTests: true, scoped: false },
];

function ticksOf(overrides: Partial<ScanTicks>): ScanTicks {
  return {
    describe: false,
    ticked: [],
    armed: [],
    onlyView: false,
    suites: {},
    folds: [],
    ...overrides,
  };
}

describe("the arguments the app hands the scan command", () => {
  it("parse for the run made when a folder opens", () => {
    expect(() => parseScanArgs(argsFor(OPEN_RUN.plan))).not.toThrow();
  });

  it("parse for a planned run with no tests-running sensor due", () => {
    const planned = plannedRun(
      MODEL,
      "rescan",
      ticksOf({ ticked: ["structure"] }),
      ROWS,
      null,
      [],
    );

    expect(planned.plan.suites).toBeUndefined();
    expect(() => parseScanArgs(argsFor(planned.plan))).not.toThrow();
  });

  it("hand Incremental a plain --describe and only Full --describe=all", () => {
    const ticks = ticksOf({ describe: true });
    const full = plannedRun(MODEL, "rescan", ticks, ROWS, null, ["a.py"]);
    const gapped = {
      ...MODEL,
      gaps: new Map([["describe", ["a.py"]]]),
    } as unknown as FreshnessModel;
    const incremental = plannedRun(gapped, "bring", ticks, ROWS, null, [
      "a.py",
    ]);

    expect(full.plan.describeAll).toBe(true);
    expect(argsFor(full.plan)).toContain("--describe=all");
    expect(incremental.plan.describeAll).toBe(false);
    expect(argsFor(incremental.plan)).toContain("--describe");
    expect(argsFor(incremental.plan)).not.toContain("--describe=all");
  });

  it("parse for a planned run with C.R.A.P. and its suites", () => {
    const planned = plannedRun(
      MODEL,
      "rescan",
      ticksOf({
        armed: ["crap"],
        suites: { crap: { ticked: ["unit"], known: ["unit"] } },
      }),
      [
        { name: "structure", runsTests: false, scoped: false },
        {
          name: "crap",
          runsTests: true,
          scoped: false,
          suites: [{ name: "unit", language: "python" }],
        },
      ],
      null,
      [],
    );
    const options = parseScanArgs(argsFor(planned.plan));

    expect(planned.plan.suites).toEqual({ crap: ["unit"] });
    expect(options.suites).toBe(SUITES_FILE);
    expect(options.sense).toEqual(["crap"]);
  });

  it("send no suites when none of the sensed sensors has any", () => {
    expect(
      new TickedPhases(false, [], { crap: ["unit"] }, []).suitesFor([]),
    ).toBeUndefined();
    expect(
      new TickedPhases(false, [], { crap: [] }, []).suitesFor(["crap"]),
    ).toBeUndefined();
    expect(
      new TickedPhases(false, [], {}, []).suitesFor(["crap"]),
    ).toBeUndefined();
    expect(
      new TickedPhases(false, [], { crap: ["unit"] }, []).suitesFor([
        "structure",
      ]),
    ).toBeUndefined();
  });
});

const srcUrl = new URL("../../src/index.ts", import.meta.url).href;

describe("the arguments the app hands a historical scan", () => {
  const fixture = JSON.parse(
    readFileSync(
      fileURLToPath(
        new URL("../../../fixtures/views/historical-scan-args.json", srcUrl),
      ),
      "utf8",
    ),
  ) as { open_folder: string[] };

  it("are not what the open folder is scanned with", () => {
    const options = parseScanArgs(fixture.open_folder.slice(1));

    expect(options.ignoreRetiredConfig).toBe(false);
  });
});

describe("what the app sends for a scan", () => {
  it("a scan carries a sense list and no analysis member", async () => {
    const { config, programs } = sensorsOf({ alpha: {} });
    const root = await inProcessAppRoot({
      config,
      programs,
      files: sampleFiles(),
      ticks: {
        describe: false,
        sensors: true,
        ticked: null,
        remembered: false,
      },
    });

    try {
      const opened = await afterOpen(root);
      const host = root.view.explorer()?.host;

      host?.run(null);
      await settledRun(root, opened);

      const started = root.service.started[opened] as Record<string, unknown>;
      const written = root.ticksWritten.at(-1) as Record<string, unknown>;

      expect(Object.keys(started)).toContain("sense");
      expect(Object.keys(started)).not.toContain("analysis");
      expect(Object.keys(written)).toContain("ticked");
      expect(Object.keys(written)).not.toContain("analysis");
    } finally {
      await disposeRoots();
    }
  });
});
