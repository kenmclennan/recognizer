import {
  type Diagnosis,
  type PlanRow,
  type RunView,
  SuiteStandings,
  TickSelection,
} from "@recognizer/core";
import type { ScanRunRecord } from "recognizer";
import { Estimate, type NamedRunRecord, type ScanHistory } from "recognizer";
import { describe, expect, it } from "vitest";
import type { ScanState } from "../../src/footer-scan";
import { NO_CHANGES } from "../../src/footer-scan";
import type { ResponsibilityState } from "../../src/responsibility-model";
import {
  effectiveTicks,
  functionCount,
  keepLastGoodSensors,
  NO_RUN,
  opensScanPanel,
  type PanelInput,
  plannedMsOf,
  planRequestOf,
  type RunState,
  registeredDespiteError,
  rowSensors,
  type ScanTicks,
  scanPanel as scanPanelAsked,
} from "../../src/scan-panel-model";
import { describeStopText, NO_PROGRESS } from "../../src/scan-progress";
import { whyOf } from "../../src/scan-why";
import type { InstalledSensor, InstalledSensors } from "../../src/sensor-run";
import {
  configOf,
  descriptionsOf,
  installedSensors,
  plainSensor,
  scanPanelSync as scanPanel,
} from "../fixtures";
import { factsFor } from "../freshness-support";
import { type DocScan, repositoryFrom } from "./repository-from";

const CONFIG = `sensors:
  crap: {}
  mutation: {}
  alpha:
    command: [node, "{repository}/a.mjs", "{commit}", "{output}"]
  beta:
    command: [node, "{repository}/b.mjs", "{commit}", "{output}"]
`;

const MINUTE = 60000;
const NOW = 100 * MINUTE;

const SCAN: ScanState = {
  origin: { branch: "main", commit: "abc1234" },
  scannedAt: NOW - 27 * MINUTE,
  changes: NO_CHANGES,
  scanning: null,
};

function installed(
  name: string,
  display: string,
  over: Partial<InstalledSensor> = {},
): InstalledSensor {
  return plainSensor(name, {
    display,
    description: `${display} does its thing.`,
    ...over,
  });
}

const LIST: InstalledSensors = {
  status: "ok",
  sensors: [
    installed("structure", "Structural analysis", {
      description:
        "Finds import cycles, files nothing imports, unused exports, private imports, long or complex functions, duplication and policy violations. Runs with every scan and needs no tests.",
    }),
    installed("crap", "C.R.A.P.", {
      runsTests: true,
      expansion: "C.R.A.P.: Change Risk Anti-Patterns.",
    }),
    installed("mutation", "Mutation", { runsTests: true, scoped: true }),
    installed("quiet", "Quiet", { listed: false }),
  ],
};

const CURRENT: Record<string, ResponsibilityState> = {
  "a.py": { kind: "current", line: "x" },
  "b.py": { kind: "current", line: "y" },
  "c.py": { kind: "missing" },
};

function allCurrent(
  modules: string[],
): Pick<PanelInput, "lines" | "descriptions"> {
  return {
    lines: { modules },
    descriptions: descriptionsOf(modules, () => "current"),
  };
}

function input(over: Partial<PanelInput> = {}): PanelInput {
  return withAnalysis({
    scan: SCAN,
    config: configOf(CONFIG),
    registeredSensors: ["crap", "mutation", "alpha", "beta"],
    describerRegistered: true,
    sensors: [],
    lines: { modules: Object.keys(CURRENT) },
    descriptions: descriptionsOf(
      Object.keys(CURRENT),
      (id) =>
        (CURRENT[id] as ResponsibilityState).kind as "current" | "missing",
    ),
    ticks: {
      describe: false,
      ticked: ["structure"],
      armed: [],
      onlyView: false,
      suites: {},
      folds: [],
    },
    run: NO_RUN,
    scanning: false,
    now: NOW,
    installed: LIST,
    ...over,
  });
}

function withAnalysis(given: PanelInput): PanelInput {
  return given.sensors.some(({ name }) => name === "structure")
    ? given
    : {
        ...given,
        sensors: [{ name: "structure", status: "ran" }, ...given.sensors],
      };
}

function run(over: Partial<RunState>): RunState {
  return { ...NO_RUN, ...over };
}

const states = (model: ReturnType<typeof scanPanel>) =>
  model.rows.map((row) => `${row.name}: ${row.text.text}`);

const fresh = input({
  lines: { modules: ["a.py"] },
  descriptions: descriptionsOf(["a.py"], () => "missing"),
});

describe("scanPanel rows", () => {
  it("lists Descriptions, Structural analysis, C.R.A.P. and Mutation in installed order with no Structure row", () => {
    const rows = scanPanel(input()).rows.map((row) => row.name);

    expect(rows.slice(0, 4)).toEqual([
      "Descriptions",
      "Structural analysis",
      "C.R.A.P.",
      "Mutation",
    ]);
    expect(rows).not.toContain("Structure");
    expect(scanPanel(input()).rows[1]?.key).toBe("structure");
  });

  it("an off sensor row changes nothing the panel shows", () => {
    const spare = {
      name: "spare",
      status: "off",
    } as PanelInput["sensors"][number];
    const withOff = input({ sensors: [spare] });

    expect(withOff.sensors.some(({ status }) => status === "off")).toBe(true);
    expect(JSON.stringify(scanPanel(withOff))).toBe(
      JSON.stringify(scanPanel(input())),
    );
  });

  it("titles the structure row by the published display", () => {
    const rows = scanPanel(
      input({
        installed: {
          status: "ok",
          sensors: [
            installed("structure", "Code shape"),
            ...(LIST.status === "ok" ? LIST.sensors.slice(1) : []),
          ],
        },
      }),
    ).rows;

    const structure = rows.find((row) => row.key === "structure");

    expect(structure?.name).toBe("Code shape");
  });

  it("lists Descriptions, Structural analysis, installed sensors by display name, then third-party sensors in config order", () => {
    expect(scanPanel(input()).rows.map((row) => row.name)).toEqual([
      "Descriptions",
      "Structural analysis",
      "C.R.A.P.",
      "Mutation",
      "alpha",
      "beta",
    ]);
  });

  it("omits an installed sensor that is not listed and makes every listed row tickable", () => {
    const rows = scanPanel(input()).rows;

    expect(rows.map((row) => row.key)).not.toContain("quiet");
    expect(rows.every((row) => row.tickable)).toBe(true);
  });

  it("disables every row only while scanning", () => {
    const idle = scanPanel(input()).rows;
    const busy = scanPanel(input({ scanning: true })).rows;

    expect(idle.find((row) => row.key === "structure")).toMatchObject({
      ticked: true,
      disabled: false,
    });
    expect(idle.some((row) => row.disabled)).toBe(false);
    expect(busy.every((row) => row.disabled)).toBe(true);
  });

  it("titles Structural analysis with the mock's wording", () => {
    expect(
      scanPanel(input()).rows.find((row) => row.key === "structure")?.title,
    ).toBe(
      "Finds import cycles, files nothing imports, unused exports, private imports, long or complex functions, duplication and policy violations. Runs with every scan and needs no tests.",
    );
  });

  it("titles an installed row with the registry's sentence and Descriptions with the mock's wording", () => {
    const rows = scanPanel(input()).rows;

    expect(rows.find((row) => row.key === "describe")?.title).toBe(
      "Writes one line per file saying what it is responsible for.",
    );
    expect(rows.find((row) => row.key === "crap")?.title).toBe(
      "C.R.A.P.: Change Risk Anti-Patterns. C.R.A.P. does its thing.",
    );
  });

  it("titles a row with its expansion and description, its description alone, or its display name", () => {
    const rows = rowSensors(
      null,
      {
        status: "ok",
        sensors: [
          plainSensor("one", {
            display: "One",
            description: "Does one.",
            expansion: "One: Over Nothing Ever.",
          }),
          plainSensor("two", { display: "Two", description: "Does two." }),
          plainSensor("three", { display: "Three" }),
        ],
      },
      [],
    );

    expect(rows.map((row) => row.title)).toEqual([
      "One: Over Nothing Ever. Does one.",
      "Does two.",
      "Three",
    ]);
  });

  it("keeps the installed order of the shared Zeta, alpha, Mid list and sorts nothing itself", () => {
    const list: InstalledSensors = {
      status: "ok",
      sensors: [
        plainSensor("z1", { display: "alpha" }),
        plainSensor("m1", { display: "Mid" }),
        plainSensor("a1", { display: "Zeta" }),
      ],
    };

    expect(rowSensors(null, list, []).map((row) => row.display)).toEqual([
      "alpha",
      "Mid",
      "Zeta",
    ]);
  });

  it("carries scoped from the entry and gives a third-party row scoped false", () => {
    const rows = rowSensors(null, LIST, ["alpha"]);

    expect(rows.find((row) => row.name === "mutation")?.scoped).toBe(true);
    expect(rows.find((row) => row.name === "crap")?.scoped).toBe(false);
    expect(rows.find((row) => row.name === "alpha")?.scoped).toBe(false);
  });

  it("shows Descriptions and third-party rows only when the installed list is unavailable", () => {
    const model = scanPanel(
      input({
        installed: { status: "unavailable", reason: "old" },
        registeredSensors: ["crap", "mutation", "alpha", "beta"],
      }),
    );

    expect(model.rows.map((row) => row.name)).toEqual([
      "Descriptions",
      "crap",
      "mutation",
      "alpha",
      "beta",
    ]);
  });

  it("is pending with no rows, reports or Scan button content while the installed list is unread", () => {
    const model = scanPanel(input({ installed: null }));

    expect(model.pending).toBe(true);
    expect(model.rows).toEqual([]);
    expect(model.reports).toEqual([]);
    expect(scanPanel(input()).pending).toBe(false);
  });

  it("renders only the header while the installed list is being read, then every row at once", () => {
    const withTally = configOf(
      CONFIG.replace(
        "  alpha:",
        '  tally:\n    command: [node, "{repository}/t.mjs", "{commit}", "{output}"]\n  alpha:',
      ),
    );
    const scan = { ...SCAN, scannedAt: NOW };

    const registeredSensors = ["crap", "mutation", "tally", "alpha", "beta"];
    const pending = scanPanel(
      input({ config: withTally, registeredSensors, installed: null, scan }),
    );

    expect(pending.header.text).toBe("Ran just now");
    expect(pending.pending).toBe(true);
    expect(pending.rows).toEqual([]);

    const loaded = scanPanel(
      input({ config: withTally, registeredSensors, scan }),
    );

    expect(loaded.pending).toBe(false);
    expect(loaded.rows.map((r) => r.name)).toEqual([
      "Descriptions",
      "Structural analysis",
      "C.R.A.P.",
      "Mutation",
      "tally",
      "alpha",
      "beta",
    ]);
  });

  it("keeps the C.R.A.P. and Mutation rows with the settings error as their reason when a test suite has no language", () => {
    const rows = scanPanel(
      input({
        config: registeredDespiteError(["crap", "mutation"]),
        configProblem: "tests: unit needs a language",
      }),
    ).rows.filter((row) => row.key === "crap" || row.key === "mutation");

    expect(rows.map((row) => row.key)).toEqual(["crap", "mutation"]);

    for (const row of rows) {
      expect(row.tone).toBe("bad");
      expect(row.text.text).not.toBe("not registered");
      expect(row.reason).toBe("tests: unit needs a language");
      expect(row.stateTitle).toBe(row.reason);
    }
  });

  it("keeps the last good installed list when a later read is unavailable", () => {
    const good: InstalledSensors = {
      status: "ok",
      sensors: [plainSensor("crap", { display: "C.R.A.P." })],
    };
    const bad: InstalledSensors = { status: "unavailable", reason: "settings" };

    expect(keepLastGoodSensors(good, bad)).toBe(good);
    expect(keepLastGoodSensors(null, bad)).toBe(bad);
    expect(keepLastGoodSensors(bad, good)).toBe(good);
  });

  it("lists every installed sensor whatever the config holds", () => {
    const list: InstalledSensors = {
      status: "ok",
      sensors: [plainSensor("coverage", { display: "Coverage" })],
    };
    const none = rowSensors(null, list, []);
    const other = rowSensors(
      configOf("sensors:\n  bespoke:\n    command: [b]\n"),
      list,
      [],
    );

    expect(none).toHaveLength(1);
    expect(other).toEqual(none);
  });

  it("lists an installed sensor once whether or not the config names it", () => {
    const coverage = plainSensor("coverage", { display: "Coverage" });
    const list: InstalledSensors = { status: "ok", sensors: [coverage] };
    const named = configOf(
      "sensors:\n  coverage:\n    command: [recognizer-sense-coverage]\n",
    );

    expect(rowSensors(null, list, ["coverage"])).toHaveLength(1);
    expect(rowSensors(named, list, ["coverage"])).toHaveLength(1);
    expect(
      rowSensors(configOf("sensors:\n  mutation: {}\n"), LIST, [
        "crap",
        "mutation",
      ]).filter((one) => one.name === "mutation"),
    ).toHaveLength(1);
  });

  it("lists a sensor the registry holds with no readable manifest as one row", () => {
    const list: InstalledSensors = {
      status: "ok",
      sensors: [
        plainSensor("coverage", { display: "Coverage" }),
        plainSensor("crap", { display: "C.R.A.P." }),
      ],
    };

    expect(
      rowSensors(null, list, ["coverage", "bespoke", "crap"]).map(
        (row) => `${row.name}:${row.display}`,
      ),
    ).toEqual(["coverage:Coverage", "crap:C.R.A.P.", "bespoke:bespoke"]);
    expect(
      rowSensors(null, { status: "unavailable", reason: "x" }, [
        "coverage",
        "bespoke",
      ]).map((row) => row.name),
    ).toEqual(["coverage", "bespoke"]);
  });

  it("keeps the suites a test-running row shows from the config", () => {
    const rows = rowSensors(
      configOf(
        "tests:\n  - name: unit\n    language: python\n    directory: .\n    command: pytest\n    coverage:\n      path: coverage/lcov.info\n      format: lcov\n",
      ),
      LIST,
      [],
    );

    expect(rows.find((row) => row.name === "crap")?.suites).toEqual([
      { name: "unit", language: "python" },
    ]);
  });
});

describe("scanPanel and the structure sensor's duplication check", () => {
  const real: InstalledSensors = {
    status: "ok",
    sensors: [
      installed("structure", "Structural analysis"),
      ...installedSensors(),
    ],
  };

  it("builds no Duplication row from the installed list", () => {
    const names = scanPanel(input({ installed: real })).rows.map(
      (row) => row.name,
    );

    expect(names).toEqual([
      "Descriptions",
      "Structural analysis",
      "C.R.A.P.",
      "Mutation",
      "alpha",
      "beta",
    ]);
  });

  it("reads an unticked structure sensor row as its last result, with no off state", () => {
    const scans = [
      {
        modules: [{ id: "a.py", kind: "module", members: [] }],
        edges: [],
        foreign: [],
        files: [{ path: "a.py", hash: "new" }],
      },
    ] as unknown as DocScan[];
    const stored = {
      name: "structure",
      status: "ran" as const,
      commit: "old",
      modified: false,
      modifiedMs: NOW - MINUTE,
      measured: { inputs: { "a.py": "old" } },
    };
    const given = input({
      scans: repositoryFrom(scans),
      lines: { modules: ["a.py"] },
      sensors: [stored],
      freshness: factsFor(repositoryFrom(scans), [stored], null),
      ticks: { ...input().ticks, ticked: [] },
    });

    expect(given.sensors.find(({ name }) => name === "structure")).toEqual(
      stored,
    );

    const row = scanPanel(given).rows.find((one) => one.key === "structure");

    expect(row?.ticked).toBe(false);
    expect(row?.state.kind).toBe("out-of-date");
    expect(row?.state.kind).not.toBe("off");
  });
});

describe("scanPanel with test reports that cannot be read", () => {
  it("shows a sensor whose findings record a tests digest as not measured with the reason, never out of date", () => {
    const scans = [
      {
        modules: [{ id: "a.py", kind: "module", members: [] }],
        edges: [],
        foreign: [],
        files: [{ path: "a.py", hash: "h1" }],
      },
    ] as unknown as DocScan[];
    const stored = {
      name: "structure",
      status: "ran" as const,
      commit: "c",
      modified: false,
      modifiedMs: NOW - MINUTE,
      measured: { inputs: { "a.py": "h1" }, tests: "t1" },
    };
    const reason = "test reports could not be read: the report is not JSON";
    const row = scanPanel(
      input({
        scans: repositoryFrom(scans),
        lines: { modules: ["a.py"] },
        sensors: [stored],
        freshness: {
          structure: {
            valid: false,
            current: [],
            recorded: ["a.py"],
            outOfDate: [],
            stale: false,
            notMeasured: reason,
          },
        },
      }),
    ).rows.find((one) => one.key === "structure");

    expect(row?.state).toEqual({ kind: "not-measured", reason });
    expect(row?.text.text).toBe("not measured");
    expect(row?.reason).toBe(reason);
    expect(row?.stateTitle).toContain(reason);
  });
});

describe("scanPanel while another process scans", () => {
  const external = () =>
    scanPanel(
      input({
        scanning: true,
        external: true,
        view: { name: "v", modules: ["a.py"] },
        run: run({ running: ["crap"], started: "crap" }),
      }),
    );

  it("disables the rows, both toggles and the primary button", () => {
    const model = external();

    expect(model.rows.every((row) => row.disabled)).toBe(true);
    expect(model.scope?.disabled).toBe(true);
    expect(model.freshness.action.mode.disabled).toBe(true);
    expect(model.button).toMatchObject({ label: "Running", disabled: true });
  });

  it("offers no Stop because the scan is not this window's", () => {
    expect(external().button.scanning).toBe(false);
    expect(
      scanPanel(input({ scanning: true, run: run({ running: ["crap"] }) }))
        .button.scanning,
    ).toBe(true);
  });
});

describe("scanPanel header", () => {
  it("reads Ran with an age and no sha", () => {
    expect(scanPanel(input()).header).toEqual({
      text: "Ran 27 minutes ago",
      moved: null,
    });
  });

  it("carries no amber phrase for changed files, and the moved text when the commit moved", () => {
    const files = scanPanel(
      input({
        scan: {
          ...SCAN,
          changes: { files: [{ path: "a.py", kind: "modified" }], moved: null },
        },
      }),
    );
    const moved = scanPanel(
      input({
        scan: {
          ...SCAN,
          changes: { files: [], moved: { branch: "main", commit: "9f8e7d6" } },
        },
      }),
    );
    const detached = scanPanel(
      input({
        scan: {
          ...SCAN,
          changes: { files: [], moved: { branch: null, commit: "9f8e7d6" } },
        },
      }),
    );

    expect(files.header.moved).toBeNull();
    expect(moved.header.moved).toBe("Now on main at 9f8e7d6");
    expect(detached.header.moved).toBe("Now at 9f8e7d6");
  });

  it("reads Scanning… while a scan runs with no progress text", () => {
    expect(scanPanel(input({ scanning: true })).header.text).toBe("Scanning…");
  });

  it("shows the progress text while a scan runs", () => {
    expect(
      scanPanel(
        input({
          scanning: true,
          progressText: "Running C.R.A.P.\u2026 2 of 3",
        }),
      ).header.text,
    ).toBe("Running C.R.A.P.\u2026 2 of 3");
  });
});

describe("scanPanel row states", () => {
  const rowOf = (model: ReturnType<typeof scanPanel>, key: string) =>
    model.rows.find((row) => row.key === key);

  it("reads Descriptions and a sensor with no result out of date on a scanned repository", () => {
    expect(states(scanPanel(fresh))).toEqual([
      "Descriptions: 1 file out of date",
      "Structural analysis: current",
      "C.R.A.P.: 1 file out of date",
      "Mutation: 1 file out of date",
      "alpha: 1 file out of date",
      "beta: 1 file out of date",
    ]);
  });

  it("reads Descriptions current with the age from the responsibilities file", () => {
    const model = scanPanel(
      input({
        ...allCurrent(["a.py", "b.py"]),
        descriptions: descriptionsOf(
          ["a.py", "b.py"],
          () => "current",
          NOW - 2 * 24 * 60 * MINUTE,
        ),
      }),
    );

    expect(rowOf(model, "describe")).toMatchObject({
      state: { kind: "current", at: NOW - 2 * 24 * 60 * MINUTE },
      text: { text: "2d" },
      stateTitle: "current, 2 days ago",
    });
  });

  it("drops the age when none is known", () => {
    const model = scanPanel(input({ ...allCurrent(["a.py"]) }));

    expect(rowOf(model, "describe")?.text.text).toBe("current");
  });

  it("reads Descriptions out of date for every out-of-date or missing file once one has a line", () => {
    const modules = Array.from({ length: 40 }, (_, at) => `m${at}.py`);
    const model = scanPanel(
      input({
        lines: { modules },
        descriptions: descriptionsOf(modules, (id) =>
          id === "m0.py"
            ? "out-of-date"
            : id === "m1.py"
              ? "current"
              : "missing",
        ),
      }),
    );

    expect(rowOf(model, "describe")?.text.text).toBe("39 files out of date");
  });

  it("reads the finished of total count for Descriptions while it runs", () => {
    const model = scanPanel(
      input({
        scanning: true,
        run: run({ running: ["describe"], started: "describe" }),
        describeProgress: { entries: 12, total: 40 },
      }),
    );

    expect(rowOf(model, "describe")?.state).toEqual({
      kind: "running",
      done: 12,
      total: 40,
    });
    expect(rowOf(model, "describe")?.text.text).toBe("12 of 40");
  });

  it("reads Mutation running with its mutant count and Structure running while extracting", () => {
    const model = scanPanel(
      input({
        scanning: true,
        extracting: true,
        run: run({ running: ["mutation"], started: "mutation" }),
        sensorProgress: {
          name: "mutation",
          phase: "sense",
          progress: { done: 251, total: 1204, unit: "functions" },
        },
      }),
    );

    expect(rowOf(model, "mutation")?.text.text).toBe("251 of 1,204");
    expect(
      model.freshness.rows.find(({ key }) => key === "scan")?.state.kind,
    ).toBe("running");
  });

  describe("a test-running sensor with suites", () => {
    const suited = `${CONFIG}tests:
  - name: unit
    language: python
    directory: tests/unit
    command: pytest
    coverage: { path: coverage.xml, format: lcov }
`;

    const running = (sensorProgress: PanelInput["sensorProgress"]) =>
      scanPanel(
        input({
          config: configOf(suited),
          ticks: {
            describe: false,
            ticked: [],
            armed: ["mutation"],
            onlyView: false,
            suites: { mutation: { ticked: ["unit"], known: ["unit"] } },
            folds: [],
          },
          scanning: true,
          run: run({ running: ["mutation"], started: "mutation" }),
          sensorProgress,
        }),
      );

    it("shows the stage on the sensor row and no suite running before any counted step", () => {
      const row = rowOf(
        running({
          name: "mutation",
          phase: "sense",
          note: "Coverage run: unit",
        }),
        "mutation",
      );

      expect(row?.text.text).toBe("Coverage run: unit");
      expect(row?.fold?.suites[0]?.state.kind).not.toBe("running");
    });

    it("shows running from the start event alone", () => {
      const row = rowOf(
        running({ name: "mutation", phase: "sense" }),
        "mutation",
      );

      expect(row?.text.icon).toBe("loader");
      expect(row?.text.text).toBe("running");
    });

    it("applies stepless counts to the only suite on the sensor and suite rows", () => {
      const row = rowOf(
        running({
          name: "mutation",
          phase: "sense",
          progress: { done: 1971, total: 3528, unit: "functions" },
        }),
        "mutation",
      );

      expect(row?.text.text).toBe("unit 1971/3528");
      expect(row?.fold?.suites[0]?.state.kind).toBe("running");
      expect(row?.fold?.suites[0]?.state.text).toBe("1971/3528");
    });

    it("shows done of total once counts arrive", () => {
      const row = rowOf(
        running({
          name: "mutation",
          phase: "sense",
          progress: { done: 3, total: 9, unit: "functions", step: "unit" },
        }),
        "mutation",
      );

      expect(row?.text.text).toBe("unit 3/9");
      expect(row?.fold?.suites[0]?.state.text).toBe("3/9");
    });

    it("shows a sensor whose findings could not be read as failed, not the fold's never", () => {
      const given = (sensors: PanelInput["sensors"]) =>
        scanPanel(
          input({
            config: configOf(suited),
            sensors: [{ name: "structure", status: "ran" }, ...sensors],
          }),
        );

      expect(rowOf(given([]), "mutation")?.fold).not.toBeNull();

      const model = given([
        { name: "mutation", status: "failed", reason: "could not be read" },
        {
          name: "crap",
          status: "ran",
          findings: 0,
          modifiedMs: null,
          measured: { inputs: {}, tests: "t" },
        },
      ]);
      const failed = rowOf(model, "mutation");
      const readable = rowOf(model, "crap");

      expect(failed?.state.kind).toBe("failed");
      expect(failed?.text).toEqual({ icon: "circle-x", text: "failed" });
      expect(failed?.fold).toBeNull();
      expect(failed?.stateTitle).toBe("failed: could not be read");
      expect(readable?.fold).not.toBeNull();
      expect(readable?.state.kind).not.toBe("failed");
    });
  });

  it.each([
    [
      "limit",
      "Stopped: usage limit reached: out of quota. 412 described, 1,628 not described. The next scan describes the rest.",
    ],
    [
      "failures",
      "Stopped: 4 describing calls failed in a row (last: out of quota). 412 described, 1,628 not described. The next scan describes the rest.",
    ],
  ] as const)(
    "keeps the describe stop sentence for %s in the note",
    (cause, note) => {
      const model = scanPanel(
        input({
          describeStop: {
            cause,
            reason: "out of quota",
            described: 412,
            notDescribed: 1628,
            threshold: 4,
          },
        }),
      );

      expect(rowOf(model, "describe")?.note).toBe(note);
    },
  );

  it("keeps skipped this scan in the note after a skip answer", () => {
    const model = scanPanel(input({ describeSkipped: true }));

    expect(rowOf(model, "describe")?.note).toBe("skipped this scan");
  });

  it("carries the confirmation card text only while a question is open", () => {
    const asked = scanPanel(
      input({
        describeAsk: {
          modules: 2040,
          model: "sonnet",
          inputTokens: 8_000_000,
          costUsd: 17.54,
        },
      }),
    );

    expect(asked.confirm).toEqual({
      heading: "Describe 2,040 files?",
      model: "Model: sonnet",
      estimate: "About 8.0M tokens, $17.54 at API prices",
    });
    expect(scanPanel(input({})).confirm).toBeNull();
  });

  it("reads a ran sensor current with the age from the findings file", () => {
    const model = scanPanel(
      input({
        sensors: [
          {
            name: "crap",
            status: "ran",
            findings: 16,
            modifiedMs: NOW - 27 * MINUTE,
          },
          { name: "alpha", status: "ran", findings: 1, modifiedMs: NOW },
        ],
      }),
    );

    expect(states(model)).toContain("C.R.A.P.: 27m");
    expect(states(model)).toContain("alpha: now");
  });

  it("prefers the session time over the file's modification time", () => {
    const model = scanPanel(
      input({
        sensors: [
          {
            name: "alpha",
            status: "ran",
            findings: 2,
            modifiedMs: NOW - 60 * MINUTE,
          },
        ],
        run: run({ ranAt: { alpha: NOW - 2 * MINUTE } }),
      }),
    );

    expect(states(model)).toContain("alpha: 2m");
  });

  it.each([
    { measured: 0, total: 5, note: "stopped, nothing measured" },
    { measured: 2, total: 5, note: "stopped, 2 of 5 functions measured" },
    { measured: 5, total: 5, note: "stopped, 5 of 5 functions measured" },
  ])(
    "reads a stopped document of $measured of $total as current and keeps the diagnosis in the note",
    ({ measured, total, note }) => {
      for (const status of ["ran", "stale"] as const) {
        const model = scanPanel(
          input({
            sensors: [
              {
                name: "mutation",
                status,
                findings: 0,
                modifiedMs: NOW - 3 * MINUTE,
                stopped: { measured, total },
              },
            ],
          }),
        );

        expect(rowOf(model, "mutation")?.state.kind).toBe("current");
        expect(rowOf(model, "mutation")?.note).toBe(note);
      }
    },
  );

  it("reads failed with the age from the held failure", () => {
    const model = scanPanel(
      input({
        run: run({ failures: { crap: "boom" }, ranAt: { crap: NOW } }),
      }),
    );

    expect(rowOf(model, "crap")?.state).toEqual({ kind: "failed", at: NOW });
    expect(rowOf(model, "crap")?.text.text).toBe("failed, just now");
  });

  it("reads failed with no age for a findings file that could not be read", () => {
    const model = scanPanel(
      input({
        sensors: [
          { name: "alpha", status: "failed", reason: "could not be read" },
        ],
      }),
    );

    expect(rowOf(model, "alpha")?.state).toEqual({ kind: "failed", at: null });
    expect(rowOf(model, "alpha")?.text.text).toBe("failed");
  });

  it("reads every planned row running during a scan and leaves the others as they were", () => {
    const model = scanPanel(
      input({
        scanning: true,
        run: run({ running: ["crap", "alpha"], started: "crap" }),
      }),
    );

    expect(rowOf(model, "crap")?.state.kind).toBe("running");
    expect(rowOf(model, "alpha")?.state.kind).toBe("running");
    expect(rowOf(model, "mutation")?.text.text).toBe("3 files out of date");
  });

  it("falls through to current for a planned row that finished in this scan", () => {
    const model = scanPanel(
      input({
        scanning: true,
        sensors: [
          { name: "crap", status: "ran", findings: 4, modifiedMs: NOW },
        ],
        run: run({
          running: ["alpha"],
          started: "alpha",
          ranAt: { crap: NOW },
        }),
      }),
    );

    expect(rowOf(model, "crap")?.text.text).toBe("now");
  });

  it("offers a disabled Running button during a scan", () => {
    expect(scanPanel(input({ scanning: true })).button).toEqual({
      scanning: true,
      label: "Running",
      disabled: true,
    });
  });
});

describe("scanPanel ticks", () => {
  it("shows nothing ticked on a fresh repository", () => {
    expect(
      scanPanel(fresh)
        .rows.filter((row) => row.ticked)
        .map((row) => row.key),
    ).toEqual(["structure"]);
  });

  it("ticks a plain sensor from the stored names and a tests-running one from armed and its suite ticks", () => {
    const model = scanPanel(
      input({
        ticks: {
          describe: true,
          ticked: ["structure", "alpha"],
          armed: ["crap"],
          onlyView: false,
          suites: {},
          folds: [],
        },
      }),
    );
    const ticked = model.rows.filter((row) => row.ticked).map((row) => row.key);

    expect(ticked).toEqual(["describe", "structure", "crap", "alpha"]);
  });

  it("ticks every plain sensor but no tests-running one when never stored and defaulting on", () => {
    const model = scanPanel(
      input({
        ticks: {
          describe: false,
          ticked: null,
          armed: [],
          onlyView: false,
          suites: {},
          folds: [],
        },
      }),
    );

    expect(
      model.rows.filter((row) => row.ticked).map((row) => row.key),
    ).toEqual(["structure", "alpha", "beta"]);
  });

  it("ticks nothing when a fresh repository defaults to no sensors", () => {
    const model = scanPanel(
      input({
        ticks: {
          describe: false,
          ticked: [],
          armed: [],
          onlyView: false,
          suites: {},
          folds: [],
        },
      }),
    );

    expect(
      model.rows.filter((row) => row.ticked).map((row) => row.key),
    ).toEqual([]);
  });

  describe("a test-running sensor's checkbox outside its fold", () => {
    const SUITED = `${CONFIG}tests:
  - name: unit
    language: python
    directory: tests/unit
    command: pytest
    coverage: { path: coverage.xml, format: lcov }
`;

    const shapes: {
      armed: string[];
      suites: ScanTicks["suites"];
      ticked: boolean;
    }[] = [
      {
        armed: ["crap"],
        suites: { crap: { ticked: [], known: ["unit"] } },
        ticked: false,
      },
      {
        armed: ["crap"],
        suites: { crap: { ticked: ["unit"], known: ["unit"] } },
        ticked: true,
      },
      { armed: ["crap"], suites: {}, ticked: true },
      { armed: [], suites: {}, ticked: false },
    ];

    const failed = {
      run: run({ failures: { crap: "boom" }, ranAt: { crap: NOW } }),
    };

    it.each([
      {
        state: "checking",
        text: "checking",
        build: (given: PanelInput) =>
          scanPanelAsked({ ...given, freshness: {} }),
      },
      {
        state: "failed",
        text: "failed, just now",
        build: (given: PanelInput) => scanPanel({ ...given, ...failed }),
      },
      {
        state: "settings error",
        text: "settings error",
        build: (given: PanelInput) =>
          scanPanel({
            ...given,
            configProblem: "tests: unit needs a language",
          }),
      },
    ])("shows core's tick on a $state row", ({ text, build }) => {
      for (const shape of shapes) {
        const given = input({ config: configOf(SUITED) });
        const model = build({
          ...given,
          ticks: { ...given.ticks, armed: shape.armed, suites: shape.suites },
        });
        const row = model.rows.find(({ key }) => key === "crap");

        expect(row?.fold).toBeNull();
        expect(row?.text.text).toBe(text);
        expect(row?.ticked).toBe(shape.ticked);
        expect(row?.tick).toBe(shape.ticked ? "on" : "off");
        expect(row?.ticked).toBe(model.freshness.ticked("crap"));
      }
    });

    it("keeps the armed tick for a sensor without suites", () => {
      const given = input(failed);
      const tickedWith = (armed: string[]) => {
        const row = scanPanel({
          ...given,
          ticks: { ...given.ticks, armed },
        }).rows.find(({ key }) => key === "crap");

        expect(row?.fold).toBeNull();

        return row?.ticked;
      };

      expect(tickedWith(["crap"])).toBe(true);
      expect(tickedWith([])).toBe(false);
    });
  });
});

function phasesFor(ticks: ScanTicks, rows: PlanRow[]) {
  const phases = TickSelection.of(ticks).phases(rows);

  return {
    plan: {
      describe: phases.describe,
      describeAll: false,
      sense: phases.sense,
      modules: null,
      suites: phases.suites,
    },
    dropped: phases.dropped,
  };
}

describe("phasesFor", () => {
  const rows = [
    { name: "crap", runsTests: true },
    { name: "duplication", runsTests: false },
    { name: "alpha", runsTests: false },
  ];

  it("plans an installed, a registered and reports an unknown sensor as dropped", () => {
    const { plan, dropped } = phasesFor(
      {
        describe: true,
        ticked: ["duplication", "alpha", "ghost"],
        armed: [],
        onlyView: false,
        suites: {},
        folds: [],
      },
      rows,
    );

    expect(plan).toEqual({
      describe: true,
      describeAll: false,
      sense: ["duplication", "alpha"],
      modules: null,
      suites: {},
    });
    expect(dropped).toEqual(["ghost"]);
  });

  it("adds a tests-running sensor only when it is in armed and one of its suites is ticked", () => {
    expect(
      phasesFor(
        {
          describe: false,
          ticked: [],
          armed: ["crap"],
          onlyView: false,
          suites: {},
          folds: [],
        },
        rows,
      ).plan.sense,
    ).toEqual(["crap"]);
    expect(
      phasesFor(
        {
          describe: false,
          ticked: ["crap"],
          armed: [],
          onlyView: false,
          suites: {},
          folds: [],
        },
        rows,
      ).plan.sense,
    ).toEqual([]);
  });

  it("runs every plain sensor when never stored", () => {
    expect(
      phasesFor(
        {
          describe: false,
          ticked: null,
          armed: [],
          onlyView: false,
          suites: {},
          folds: [],
        },
        rows,
      ).plan.sense,
    ).toEqual(["duplication", "alpha"]);
  });
});

const SCANS: DocScan[] = [
  {
    modules: [
      {
        id: "a.py",
        kind: "module",
        members: [
          { name: "f", exported: true, kind: "function" },
          { name: "g", exported: true, kind: "function" },
          { name: "K", exported: true, kind: "constant" },
        ],
      },
      {
        id: "b.py",
        kind: "module",
        members: [
          {
            name: "C",
            exported: true,
            kind: "class",
            methods: [
              { name: "m", visibility: "public", params: [] },
              { name: "n", visibility: "public", params: [] },
            ],
          },
        ],
      },
      { id: "c.py", kind: "module" },
    ],
    edges: [],
    foreign: [],
  } as unknown as DocScan,
];

describe("functionCount", () => {
  it("counts function members and the methods of classes, over every file with no scope", () => {
    expect(functionCount(repositoryFrom(SCANS), null)).toBe(4);
  });

  it("counts only the scoped files", () => {
    expect(functionCount(repositoryFrom(SCANS), ["a.py"])).toBe(2);
    expect(functionCount(repositoryFrom(SCANS), ["b.py", "c.py"])).toBe(2);
    expect(functionCount(repositoryFrom(SCANS), ["gone.py"])).toBe(0);
  });
});

describe("scanPanel only this view", () => {
  const view = { name: "engine-loop", modules: ["a.py"] };
  const ticked = (onlyView: boolean) => ({
    describe: true,
    ticked: [],
    armed: ["mutation"],
    onlyView,
    suites: {},
    folds: [],
  });
  const row = (model: ReturnType<typeof scanPanel>, key: string) =>
    model.rows.find((one) => one.key === key);

  it("shows the switch for a canvas, captioned with the view's name or This canvas and the file count", () => {
    expect(scanPanel(input()).scope).toBeNull();
    expect(scanPanel(input({ view })).scope).toEqual({
      caption: "engine-loop, 1",
      on: false,
      disabled: false,
      canvasEmpty: false,
    });
    expect(
      scanPanel(input({ view: { name: "v", modules: ["a.py", "b.py"] } })).scope
        ?.caption,
    ).toBe("v, 2");
    expect(
      scanPanel(input({ view: { name: null, modules: ["a.py"] } })).scope
        ?.caption,
    ).toBe("This canvas, 1");
  });

  it("scopes the files the freshness model counts to the open view when the switch is on", () => {
    const untitled = { name: null, modules: ["a.py"] };
    const on = scanPanel(
      input({
        view: untitled,
        scans: repositoryFrom(SCANS),
        ticks: ticked(true),
      }),
    );
    const off = scanPanel(
      input({
        view: untitled,
        scans: repositoryFrom(SCANS),
        ticks: ticked(false),
      }),
    );

    expect(on.freshness.scopeCount).toBe(1);
    expect(off.freshness.scopeCount).toBe(3);
  });

  it("locks the switch while scanning and reflects the stored value", () => {
    const model = scanPanel(
      input({ view, scanning: true, ticks: ticked(true) }),
    );

    expect(model.scope).toEqual({
      caption: "engine-loop, 1",
      on: true,
      disabled: true,
      canvasEmpty: false,
    });
  });

  it("reads Descriptions from the view's files with the switch on and from all of them with it off", () => {
    const off = scanPanel(input({ view, ticks: ticked(false) }));
    const on = scanPanel(input({ view, ticks: ticked(true) }));
    const other = scanPanel(
      input({ view: { name: "v", modules: ["c.py"] }, ticks: ticked(true) }),
    );

    expect(row(off, "describe")?.text.text).toBe("1 file out of date");
    expect(row(on, "describe")?.state.kind).toBe("current");
    expect(row(other, "describe")?.state.kind).toBe("out-of-date");
  });

  it("reads a sensor with no result out of date over the scope's files when the scope changes", () => {
    const off = scanPanel(
      input({ scans: repositoryFrom(SCANS), ticks: ticked(false) }),
    );
    const on = scanPanel(
      input({ view, scans: repositoryFrom(SCANS), ticks: ticked(true) }),
    );

    expect(row(off, "crap")?.state).toEqual({
      kind: "out-of-date",
      modules: ["a.py", "b.py", "c.py"],
    });
    expect(row(on, "crap")?.state).toEqual({
      kind: "out-of-date",
      modules: ["a.py"],
    });
    expect(row(on, "alpha")?.state).toEqual(row(on, "crap")?.state);
  });

  it("ignores the stored switch when no view is open", () => {
    const model = scanPanel(
      input({ scans: repositoryFrom(SCANS), ticks: ticked(true) }),
    );

    expect(model.freshness.scopeCount).toBe(3);
    expect(model.scope).toBeNull();
  });
});

describe("scanPanel freshness", () => {
  const freshScan = {
    modules: ["a.py", "b.py"].map((id) => ({
      id,
      kind: "module",
      members: [{ name: "f", exported: true, kind: "function" }],
    })),
    edges: [],
    foreign: [],
    files: [
      { path: "a.py", hash: "ha" },
      { path: "b.py", hash: "hb" },
    ],
  } as unknown as DocScan;

  const crap = (inputs: Record<string, string>) => ({
    name: "crap",
    status: "ran" as const,
    findings: 0,
    modifiedMs: null,
    measured: { inputs, tests: "t" },
  });

  const others = ["structure", "mutation", "alpha", "beta"].map((name) => ({
    ...crap({ "a.py": "ha", "b.py": "hb" }),
    name,
  }));

  const base = (inputs: Record<string, string>) =>
    input({
      sensors: [crap(inputs), ...others],
      scans: repositoryFrom([freshScan]),
      ...allCurrent(["a.py", "b.py"]),
      ticks: {
        describe: true,
        ticked: [],
        armed: ["crap"],
        onlyView: false,
        suites: {},
        folds: [],
      },
      freshness: factsFor(
        repositoryFrom([freshScan]),
        [crap(inputs), ...others],
        "t",
      ),
    });

  it("reads a sensor core publishes as stale as stale and one it publishes as ran as ran", () => {
    const given = base({ "a.py": "ha", "b.py": "hb" });
    const reported = { at: new Date(NOW).toISOString(), commit: "abcdef0123" };
    const staleOf = (status: "ran" | "stale") =>
      scanPanel({
        ...given,
        sensors: [
          { ...crap({ "a.py": "ha", "b.py": "hb" }), reported, status },
        ],
      }).reports.find(({ name }) => name === "crap")?.stale;

    expect(staleOf("ran")).toBe(false);
    expect(staleOf("stale")).toBe(true);
  });

  it("keeps the second line of a ran, partly row when a file gap replaces the state", () => {
    const withWhy = base({ "a.py": "ha", "b.py": "old" });
    const model = scanPanel({
      ...withWhy,
      sensors: [
        {
          ...crap({ "a.py": "ha", "b.py": "old" }),
          diagnosis: { code: "tests-failed", line: "3 failed" },
        },
      ],
    });
    const row = model.rows.find(({ key }) => key === "crap");

    expect(row?.text.text).toBe("1 file out of date");
    expect(row?.why).not.toBeNull();
  });

  it("reads a test-running sensor with suites out of date on its row when the button offers an update", () => {
    const suited = `${CONFIG}tests:
  - name: unit
    language: python
    directory: tests/unit
    command: pytest
    coverage: { path: coverage.xml, format: lcov }
`;
    const ranAt = new Date(NOW - MINUTE).toISOString();
    const given = base({ "a.py": "ha", "b.py": "old" });
    const model = scanPanel({
      ...given,
      config: configOf(suited),
      sensors: [
        {
          ...crap({ "a.py": "ha", "b.py": "old" }),
          suites:
            new SuiteStandings([{ name: "unit", status: "ok", ranAt }]).all() ??
            [],
        },
        ...others,
      ],
      ticks: {
        ...given.ticks,
        suites: { crap: { ticked: ["unit"], known: ["unit"] } },
      },
    });
    const row = model.rows.find(({ key }) => key === "crap");

    expect(row?.fold).not.toBeNull();
    expect(model.button.label).toBe("Update 1 file");
    expect(row?.text.text).toBe("1 file out of date");
    expect(row?.tone).toBeNull();
    expect(row?.state.kind).toBe("out-of-date");
  });

  it("keeps a test-running sensor's suite summary on its row when it is current", () => {
    const suited = `${CONFIG}tests:
  - name: unit
    language: python
    directory: tests/unit
    command: pytest
    coverage: { path: coverage.xml, format: lcov }
`;
    const ranAt = new Date(NOW - MINUTE).toISOString();
    const given = base({ "a.py": "ha", "b.py": "hb" });
    const model = scanPanel({
      ...given,
      config: configOf(suited),
      sensors: [
        {
          ...crap({ "a.py": "ha", "b.py": "hb" }),
          suites:
            new SuiteStandings([{ name: "unit", status: "ok", ranAt }]).all() ??
            [],
        },
        ...others,
      ],
      ticks: {
        ...given.ticks,
        suites: { crap: { ticked: ["unit"], known: ["unit"] } },
      },
    });
    const row = model.rows.find(({ key }) => key === "crap");

    expect(row?.state.kind).toBe("current");
    expect(row?.tone).toBe("ok");
  });

  it("summarises the changed file and offers Update 1 file", () => {
    const model = scanPanel(base({ "a.py": "ha", "b.py": "old" }));
    const row = model.rows.find(({ key }) => key === "crap");

    expect(model.freshness.summary.head).toBe(
      "C.R.A.P. is out of date on 1 file",
    );
    expect(model.freshness.update).toEqual(["b.py"]);
    expect(row?.text.text).toBe("1 file out of date");
    expect(model.button).toEqual({
      scanning: false,
      label: "Update 1 file",
      disabled: false,
    });
  });

  it("says everything is current and offers a disabled Up to date when every ticked result is current", () => {
    const model = scanPanel(base({ "a.py": "ha", "b.py": "hb" }));

    expect(model.freshness.summary.head).toBe(
      "Everything on the repository is current",
    );
    expect(model.button).toEqual({
      scanning: false,
      label: "Up to date",
      disabled: true,
    });
  });

  it("a_run_ending_with_no_edits_never_shows_an_update_offer", () => {
    const given = base({ "a.py": "ha", "b.py": "hb" });
    const ended = {
      phase: "finished" as const,
      ended_at: "2026-11-12T09:00:05.000Z",
      exit: 0,
    };
    const sequence = [
      { ...given, ...runOf({ phase: "running" }), scanning: true },
      { ...given, ...runOf(ended), scanning: false },
      { ...given, ...runOf(ended), scanning: false },
    ];
    const models = sequence.map((one) => scanPanel(one));
    const first = sequence.findIndex(
      (one) => one.runView?.run?.state === "finished",
    );

    expect(first).toBeGreaterThan(0);

    for (const model of models.slice(first)) {
      expect(model.button.label).not.toMatch(/^Update/);
      expect(model.freshness.update).toEqual([]);
    }
  });

  it("reads a sensor with no findings document as out of date over every file and offers to run it", () => {
    const model = scanPanel({
      ...base({}),
      sensors: [{ name: "structure", status: "ran" }, ...others],
    });

    expect(model.freshness.summary.head).toBe(
      "C.R.A.P. is out of date on 2 files",
    );
    expect(model.rows.find(({ key }) => key === "crap")?.text.text).toBe(
      "2 files out of date",
    );
    expect(model.button.label).toBe("Update 2 files");
  });

  it("scopes the summary to the open view's files", () => {
    const model = scanPanel({
      ...base({ "a.py": "ha", "b.py": "old" }),
      view: { name: "engine", modules: ["a.py"] },
      ticks: {
        describe: true,
        ticked: [],
        armed: ["crap"],
        onlyView: true,
        suites: {},
        folds: [],
      },
    });

    expect(model.freshness.summary.head).toBe(
      "Everything on this canvas is current",
    );
  });

  it("reads a sensor out of date for a file it measured that the working tree changed", () => {
    const given = base({ "a.py": "ha", "b.py": "hb" });
    const model = scanPanel({
      ...given,
      scan: {
        ...SCAN,
        changes: { files: [{ path: "a.py", kind: "modified" }], moved: null },
      },
    });
    const crapRow = model.rows.find(({ key }) => key === "crap");

    expect(crapRow).toBeDefined();
    expect(crapRow?.state).toEqual({ kind: "out-of-date", modules: ["a.py"] });
    expect(model.rows.find(({ key }) => key === "structure")?.state.kind).toBe(
      "out-of-date",
    );
  });

  it("reads a sensor out of date for a file added since the scan that it never measured", () => {
    const given = base({ "a.py": "ha", "b.py": "hb" });
    const model = scanPanel({
      ...given,
      scan: {
        ...SCAN,
        changes: { files: [{ path: "new.ts", kind: "added" }], moved: null },
      },
    });
    const crapRow = model.rows.find(({ key }) => key === "crap");

    expect(crapRow).toBeDefined();
    expect(crapRow?.state).toEqual({
      kind: "out-of-date",
      modules: ["new.ts"],
    });
  });

  it("reads Structural analysis out of date for a file added since the scan", () => {
    const given = base({ "a.py": "ha", "b.py": "hb" });
    const withAdded: PanelInput = {
      ...given,
      scan: {
        ...SCAN,
        changes: { files: [{ path: "new.ts", kind: "added" }], moved: null },
      },
    };
    const row = scanPanel(withAdded).rows.find(
      ({ key }) => key === "structure",
    );

    expect(row).toBeDefined();
    expect(row?.state).toEqual({ kind: "out-of-date", modules: ["new.ts"] });
    expect(planRequestOf(withAdded).changed).toEqual(["new.ts"]);
    expect(planRequestOf(withAdded).added).toEqual(["new.ts"]);

    const scoped: PanelInput = {
      ...withAdded,
      view: { name: "engine", modules: ["a.py"] },
      ticks: { ...given.ticks, onlyView: true },
    };
    const scopedRow = scanPanel(scoped).rows.find(
      ({ key }) => key === "structure",
    );

    expect(scopedRow?.state.kind).toBe("current");
    expect(planRequestOf(scoped).added).toEqual([]);
    expect(planRequestOf(scoped).changed).toEqual([]);
  });

  it("leaves a sensor current for an added file when the scope is limited to a view", () => {
    const given = base({ "a.py": "ha", "b.py": "hb" });
    const model = scanPanel({
      ...given,
      scan: {
        ...SCAN,
        changes: { files: [{ path: "new.ts", kind: "added" }], moved: null },
      },
      view: { name: "engine", modules: ["a.py"] },
      ticks: { ...given.ticks, onlyView: true },
    });
    const crapRow = model.rows.find(({ key }) => key === "crap");

    expect(crapRow).toBeDefined();
    expect(crapRow?.state.kind).toBe("current");
  });

  it("leaves a sensor current after a branch switch that lists no changed file", () => {
    const given = base({ "a.py": "ha", "b.py": "hb" });
    const model = scanPanel({
      ...given,
      scan: {
        ...SCAN,
        changes: { files: [], moved: { branch: "main", commit: "9f8e7d6" } },
      },
    });

    expect(model.rows.find(({ key }) => key === "crap")?.state.kind).toBe(
      "current",
    );
  });

  it("plans no changed file for a branch switch alone and only the listed file when one differs", () => {
    const given = base({ "a.py": "ha", "b.py": "hb" });
    const moved = { branch: "main", commit: "9f8e7d6" };
    const switched = {
      ...given,
      scan: { ...SCAN, changes: { files: [], moved } },
    };
    const edited = {
      ...given,
      scan: {
        ...SCAN,
        changes: {
          files: [{ path: "a.py", kind: "modified" as const }],
          moved,
        },
      },
    };

    expect(planRequestOf(switched).changed).toEqual([]);
    expect(planRequestOf(edited).changed).toEqual(["a.py"]);

    expect(scanPanel(edited).planned?.modules).toBe(1);
    expect(scanPanel(switched).planned?.modules).toBe(0);
  });
});

describe("scanPanel why", () => {
  const FIX = "cargo install cargo-llvm-cov";
  const refusal = (name: string, diagnosis: Diagnosis) =>
    scanPanel(
      input({
        run: run({
          failures: { [name]: "refused" },
          diagnoses: { [name]: diagnosis },
          ranAt: { [name]: NOW },
        }),
      }),
    ).rows.find((row) => row.key === name);
  const completed = (diagnosis: Diagnosis) =>
    scanPanel(
      input({
        sensors: [
          {
            name: "crap",
            status: "ran",
            findings: 2,
            modifiedMs: NOW,
            diagnosis,
          },
        ],
      }),
    ).rows.find((row) => row.key === "crap");

  it("reads failed for a refusal with tool-missing and offers the fix to copy", () => {
    const row = refusal("crap", {
      code: "tool-missing",
      line: `pytest is missing. Add it with ${FIX}`,
      fix: FIX,
    });

    expect(row?.state).toEqual({ kind: "failed", at: NOW });
    expect(row?.why).toEqual({
      segments: [
        { text: "pytest is missing. Add it with ", code: false },
        { text: FIX, code: true },
        { text: ".", code: false },
      ],
      copy: FIX,
      log: false,
    });
  });

  it("reads failed for tests-failed, marks the first failing name and offers the log", () => {
    const row = refusal("mutation", {
      code: "tests-failed",
      line: "Suite fails. Failing: t::a and 2 more",
      failing: { count: 3, names: ["t::a"] },
    });

    expect(row?.state).toEqual({ kind: "failed", at: NOW });
    expect(row?.why?.segments).toContainEqual({ text: "t::a", code: true });
    expect(row?.why).toMatchObject({ copy: null, log: true });
  });

  it("gives coverage-unavailable a refusal with the log only when there is no fix", () => {
    expect(
      refusal("mutation", {
        code: "coverage-unavailable",
        line: `Needs coverage. Install ${FIX}`,
        fix: FIX,
      })?.why,
    ).toMatchObject({ copy: FIX, log: false });
    expect(
      refusal("mutation", {
        code: "coverage-unavailable",
        line: "Needs coverage, see the log",
      })?.why,
    ).toMatchObject({ copy: null, log: true });
  });

  it("shows the why of a completed run whose diagnosis carries a code of the plugin's own", () => {
    const row = completed({
      code: "custom-code",
      line: "The plugin could not measure",
      fix: FIX,
    });

    expect(row?.why).toMatchObject({ copy: FIX, log: false });
  });

  it("reads a completed tests-failed run as current and keeps its diagnosis beneath", () => {
    const row = completed({
      code: "tests-failed",
      line: "3 tests failed, so coverage may read low",
      failing: { count: 3, names: [] },
    });

    expect(row?.state).toEqual({ kind: "current", at: NOW });
    expect(row?.why).toMatchObject({ copy: null, log: true });
  });

  it("reads a completed coverage-unavailable run as current with a fix to copy", () => {
    const row = completed({
      code: "coverage-unavailable",
      line: `No coverage. Install ${FIX}`,
      fix: FIX,
    });

    expect(row?.state).toEqual({ kind: "current", at: NOW });
    expect(row?.why).toMatchObject({ copy: FIX, log: false });
  });

  it("keeps failed and no second line for a failure with no diagnosis", () => {
    const row = scanPanel(
      input({
        run: run({ failures: { crap: "boom" }, ranAt: { crap: NOW } }),
      }),
    ).rows.find((one) => one.key === "crap");

    expect(row?.text.text).toBe("failed, just now");
    expect(row?.why).toBeNull();
  });

  it("gives a live row no second line", () => {
    const model = scanPanel(
      input({
        scanning: true,
        run: run({
          running: ["crap"],
          started: "crap",
          diagnoses: { crap: { code: "tool-missing", line: "x" } },
        }),
      }),
    );

    expect(model.rows.find((row) => row.key === "crap")?.why).toBeNull();
  });

  it("survives a reload from the status alone", () => {
    const row = scanPanel(
      input({
        sensors: [
          {
            name: "crap",
            status: "ran",
            findings: 1,
            modifiedMs: NOW - 5 * MINUTE,
            diagnosis: { code: "tests-failed", line: "3 failed" },
          },
        ],
      }),
    ).rows.find((one) => one.key === "crap");

    expect(row?.text.text).toBe("5m");
    expect(row?.stateTitle).toContain("current, 5 minutes ago");
    expect(row?.why).not.toBeNull();
  });
});

describe("whyOf", () => {
  it("gives no code segment for a fix that is not in the line and still sets copy", () => {
    const why = whyOf({
      code: "tool-missing",
      line: "Missing tool.",
      fix: "do x",
    });

    expect(why.segments).toEqual([{ text: "Missing tool.", code: false }]);
    expect(why.copy).toBe("do x");
  });

  it("keeps a lower-case first letter", () => {
    expect(
      whyOf({ code: "tests-failed", line: "pytest failed." }).segments[0]?.text,
    ).toBe("pytest failed.");
  });

  it("adds exactly one full stop when the line has none and none when it ends in one", () => {
    const text = (line: string) =>
      whyOf({ code: "tests-failed", line })
        .segments.map((one) => one.text)
        .join("");

    expect(text("3 failed")).toBe("3 failed.");
    expect(text("3 failed.")).toBe("3 failed.");
    expect(text("really?")).toBe("really?");
  });
});

describe("scanPanel remembered refusal", () => {
  const remembered = (
    diagnosis: Diagnosis | undefined,
    over: Partial<PanelInput> = {},
    modifiedMs: number | null = NOW - 5 * MINUTE,
  ) =>
    scanPanel(
      input({
        sensors: [
          {
            name: "crap",
            status: "ran",
            findings: 2,
            modifiedMs,
            refusal: {
              reason: "failed",
              ...(diagnosis === undefined ? {} : { diagnosis }),
              at: NOW - MINUTE,
            },
          },
        ],
        ...over,
      }),
    ).rows.find((row) => row.key === "crap");

  it.each(["tool-missing", "tests-failed", "coverage-unavailable"] as const)(
    "reads a %s refusal as failed with the findings' age",
    (code) => {
      const diagnosis: Diagnosis = { code, line: "why" };
      const row = remembered(diagnosis);

      expect(row?.text.text).toBe("failed, 5 minutes ago");
      expect(row?.why).toEqual(whyOf(diagnosis));
    },
  );

  it("reads a refusal with no diagnosis as failed with no second line", () => {
    const row = remembered(undefined);

    expect(row?.text.text).toBe("failed, 5 minutes ago");
    expect(row?.why).toBeNull();
  });

  it("takes the age from the refusal when the sensor has no document", () => {
    const row = remembered(undefined, {}, null);

    expect(row?.text.text).toBe("failed, 1 minute ago");
  });

  it("lets this session's failure outrank a remembered refusal", () => {
    const row = remembered(
      { code: "tests-failed", line: "old" },
      {
        run: run({
          failures: { crap: "refused" },
          diagnoses: { crap: { code: "tool-missing", line: "new" } },
          ranAt: { crap: NOW },
        }),
      },
    );

    expect(row?.text.text).toBe("failed, just now");
    expect(row?.why).toEqual(whyOf({ code: "tool-missing", line: "new" }));
  });

  it("does not turn a failed row into out of date for a file gap", () => {
    const row = remembered(
      { code: "tests-failed", line: "why" },
      { scans: repositoryFrom(SCANS) },
    );

    expect(row?.state.kind).toBe("failed");
  });
});

describe("the scope's canvasEmpty flag", () => {
  it("is true at exactly 0 files and false at 1", () => {
    expect(
      scanPanel(input({ view: { name: "v", modules: [] } })).scope?.canvasEmpty,
    ).toBe(true);
    expect(
      scanPanel(input({ view: { name: "v", modules: ["a.py"] } })).scope
        ?.canvasEmpty,
    ).toBe(false);
  });
});

type PreflightGap = ScanRunRecord["gaps"][number];

const GAP_PY: PreflightGap = {
  id: "crap:python:sensors:environment",
  line: "coverage and pytest are not installed",
  needs: ["crap"],
};

const GAP_RUST: PreflightGap = {
  id: "mutation:rust:root:cargo-llvm-cov-is-not-installed",
  line: "cargo-llvm-cov is not installed",
  needs: ["mutation"],
};

function record(over: Partial<ScanRunRecord> = {}): ScanRunRecord {
  return {
    version: 6,
    suites: {},
    run_id: "run-1",
    pid: 4242,
    pgid: 4242,
    started_at: "2026-11-12T09:00:00.000Z",
    started_by: "app",
    repository: "/work/repo",
    sensors: ["crap", "mutation"],
    describe: false,
    phase: "checking",
    ended_at: null,
    exit: null,
    gaps: [],
    failure: null,
    commit: null,
    ran: null,
    languages: null,
    ...over,
  };
}

function runFrom(one: ScanRunRecord): RunView {
  const active = one.phase === "checking" || one.phase === "running";

  return {
    id: one.run_id,
    startedBy: one.started_by,
    startedFrom: null,
    startedAt: one.started_at,
    scope: { kind: "working-tree" },
    sensors: one.sensors,
    describe: one.describe,
    suites: one.suites,
    state: one.phase,
    endedAt: one.ended_at,
    exit: one.exit,
    gaps: one.gaps,
    failure: one.failure,
    ran: one.ran,
    plugins: one.sensors.map((name) => ({
      name,
      phase: "sense" as const,
      state: active ? ("queued" as const) : ("finished" as const),
      progress: null,
      stage: null,
      estimateMs: null,
      effectiveEstimate: null,
      failure: null,
      tally: null,
      durationMs: null,
    })),
    remaining: null,
    confirmation: null,
    describeHalt: null,
    logPath: null,
  };
}

function runOf(over: Partial<ScanRunRecord> = {}): Partial<PanelInput> {
  return {
    runView: {
      run: runFrom(record(over)),
      progress: NO_PROGRESS,
      starting: null,
      adoptedAtOpen: null,
    },
  };
}

function refused(...list: PreflightGap[]): Partial<PanelInput> {
  return runOf({
    phase: "refused",
    ended_at: "2026-11-12T09:00:01.000Z",
    exit: 4,
    gaps: list,
  });
}

const bothTicked = {
  describe: false,
  ticked: [],
  armed: ["crap", "mutation"],
  onlyView: false,
  suites: {},
  folds: [],
};

describe("the run card", () => {
  it("reads Checking before the scan on the card and Stop as the only button", () => {
    const model = scanPanel(input({ ...runOf(), scanning: true }));

    expect(model.run?.card).toMatchObject({
      head: "Checking tools",
      line: null,
      tone: "run",
    });
    expect(model.button).toMatchObject({
      label: "Stop",
      disabled: false,
      scanning: true,
      stop: true,
    });
  });

  it("reads Nothing ran with the set-up line and each gap when a run is refused", () => {
    const model = scanPanel(
      input({ ticks: bothTicked, ...refused(GAP_PY, GAP_RUST) }),
    );

    expect(model.run?.card).toMatchObject({
      head: "Nothing ran",
      line: "Set it up or untick the sensor.",
    });
    expect(model.run?.card.gaps.map((item) => [item.line, item.where])).toEqual(
      [
        ["coverage and pytest are not installed", "C.R.A.P."],
        ["cargo-llvm-cov is not installed", "Mutation"],
      ],
    );
  });

  it("reads Scan did not start for a whole-scan failure through the real display lookup", () => {
    const model = scanPanel(
      input(
        runOf({
          phase: "failed",
          ended_at: "2026-11-12T09:00:01.000Z",
          exit: 1,
          failure: {
            sensor: "scan",
            suite: null,
            code: null,
            reason: "claude is not registered",
          },
        }),
      ),
    );

    expect(model.run?.card.head).toBe("Scan did not start");
    expect(model.run?.card.line).toBe("claude is not registered");
    expect(model.run?.card.head).not.toContain("Structure");
  });

  it("offers Check again and scan, enabled, whenever the current run is refused", () => {
    const model = scanPanel(
      input({ ticks: bothTicked, ...refused(GAP_PY, GAP_RUST) }),
    );

    expect(model.button).toEqual({
      scanning: false,
      label: "Check again and scan",
      disabled: false,
    });
  });

  it("drops a gap whose only sensor is unticked, from the list and the help lines", () => {
    const model = scanPanel(
      input({
        ticks: { ...bothTicked, armed: ["mutation"] },
        ...refused(GAP_PY, GAP_RUST),
      }),
    );

    expect(model.run?.card.gaps.map((item) => item.id)).toEqual([GAP_RUST.id]);
    expect(model.run?.card.help.map((line) => line.sensor)).toEqual([
      "mutation",
    ]);
  });

  it("does not block on a gap in an unticked sensor", () => {
    const model = scanPanel(
      input({
        ticks: { ...bothTicked, armed: [] },
        ...refused(GAP_PY, GAP_RUST),
      }),
    );

    expect(model.run).toBeNull();
    expect(model.summary).toEqual(model.freshness.summary);
    expect(model.button.label).toBe(model.freshness.action.primary.label);
  });

  it("keeps a gap whose needs still hold a ticked sensor and names only the ticked one", () => {
    const shared: PreflightGap = { ...GAP_PY, needs: ["crap", "mutation"] };
    const model = scanPanel(
      input({
        ticks: { ...bothTicked, armed: ["mutation"] },
        ...refused(shared),
      }),
    );

    expect(model.run?.card.gaps[0]?.where).toBe("Mutation");
  });

  it("names a help line for each sensor that reported a gap and for no other gap", () => {
    const ticks = {
      describe: true,
      ticked: [],
      armed: ["crap", "mutation"],
      onlyView: false,
      suites: {},
      folds: [],
    };
    const others: PreflightGap[] = [
      { id: "no-commit", line: "no commit", needs: ["crap", "mutation"] },
      { id: "describe:arguments", line: "bad arguments", needs: ["describe"] },
      { id: "toolchain:uv", line: "uv is missing", needs: ["scan"] },
    ];
    const mixed = scanPanel(
      input({
        ticks,
        ...refused(
          { id: "crap:api:pytest-cov-missing", line: "a", needs: ["crap"] },
          { id: "crap:config:no-suites", line: "b", needs: ["crap"] },
          {
            id: "mutation:api:pytest-cov-missing",
            line: "c",
            needs: ["mutation"],
          },
          ...others,
        ),
      }),
    );

    expect(mixed.run?.card.gaps.length).toBeGreaterThanOrEqual(4);
    expect(mixed.run?.card.help).toEqual([
      {
        sensor: "crap",
        text: "To set this up with an agent:",
        command: "recognizer help sensors crap",
      },
      {
        sensor: "mutation",
        text: "To set this up with an agent:",
        command: "recognizer help sensors mutation",
      },
    ]);

    const none = scanPanel(input({ ticks, ...refused(...others) }));

    expect(none.run?.card.gaps.map((item) => item.id)).toEqual([
      "no-commit",
      "describe:arguments",
    ]);
    expect(none.run?.card.help).toEqual([]);
  });

  it("is the normal panel when preflight is idle", () => {
    const model = scanPanel(input());

    expect(model.run).toBeNull();
    expect(model.summary).toEqual(model.freshness.summary);
  });

  it("locks every tick and shows the running subtitle while a run is live", () => {
    const model = scanPanel(input({ ...runOf({ phase: "running" }) }));

    expect(model.header.text).toBe("A scan is running.");
    expect(
      model.rows
        .filter((row) => row.key !== "structure")
        .every((row) => row.disabled),
    ).toBe(true);
  });
});

describe("describeStopText for a failures stop", () => {
  const stop = {
    cause: "failures",
    reason: "",
    described: 1,
    notDescribed: 2,
    threshold: 4,
  } as const;

  it("includes the last reason when there is one", () => {
    expect(
      describeStopText({ ...stop, reason: "unknown option --model" }),
    ).toBe(
      "Stopped: 4 describing calls failed in a row (last: unknown option --model). 1 described, 2 not described. The next scan describes the rest.",
    );
  });

  it("prints the earlier text when the reason is empty", () => {
    expect(describeStopText(stop)).toBe(
      "Stopped: 4 describing calls failed in a row. 1 described, 2 not described. The next scan describes the rest.",
    );
  });
});

describe("scanPanel estimate line", () => {
  const files = [
    {
      name: "20261103T090000000Z-scan.json",
      text: JSON.stringify({
        log_version: 1,
        kind: "scan",
        started: "2026-11-03T09:00:00.000Z",
        finished: "2026-11-03T09:10:00.000Z",
        by: "ken",
        arguments: [],
        outcome: "ok",
        exit: 0,
        phases: [
          {
            phase: "sense",
            entries: [
              {
                name: "structure",
                command: ["x"],
                status: 0,
                outcome: "ok",
                duration_ms: 6000,
                modules: 3,
                stderr: "",
              },
              {
                name: "mutation",
                command: ["x"],
                status: 0,
                outcome: "ok",
                duration_ms: 160000,
                modules: 3,
                fixed_ms: 100000,
                work: { unit: "functions", performed: 3 },
                stderr: "",
              },
            ],
          },
        ],
      }),
    },
  ];
  const history = Estimate.fromRecords(
    files.map(({ name, text }) => ({
      name,
      record: JSON.parse(text) as NamedRunRecord["record"],
    })),
  ).history;
  type Given = Partial<PanelInput> & { history?: ScanHistory | undefined };
  const inputOf = (
    over: Given = {},
  ): PanelInput & { history?: ScanHistory } => {
    const { history: given, ...rest } = over;

    return {
      ...input(rest),
      ...(given === undefined ? {} : { history: given }),
    };
  };
  const panel = (given: PanelInput & { history?: ScanHistory }) => {
    const { history: known, ...rest } = given;
    const asked = scanPanel(rest).estimateRequest;

    return scanPanel({
      ...rest,
      ...(known === undefined || asked === null
        ? {}
        : {
            estimate: Estimate.of(known).answer(asked),
          }),
    });
  };
  const toPerform = (count: number) => ({
    mutation: { unit: "functions", to_perform: count },
  });
  const mutating = (over: Given = {}) =>
    inputOf({
      history,
      work: toPerform(3),
      ticks: {
        describe: false,
        ticked: ["structure"],
        armed: ["mutation"],
        onlyView: false,
        suites: {},
        folds: [],
      },
      ...over,
    });

  it("shows no line when the ticked checks are up to date", () => {
    const model = panel(inputOf({ history }));

    expect(model.button.label).toBe("Ticked checks are up to date");
    expect(model.estimate).toBeNull();
  });

  it("hides the estimate for an up-to-date panel and for Checking", () => {
    const base = inputOf({
      history,
      config: configOf(""),
      registeredSensors: [],
      installed: { status: "ok", sensors: [] },
    });
    const checking = scanPanelAsked({ ...base, plan: null });
    const nothing = panel(base);

    expect(checking.button.label).toBe("Checking");
    expect(checking.estimate).toBeNull();
    expect(nothing.button.label).toBe("Nothing ticked to run");
    expect(nothing.estimate).toBeNull();
  });

  it("shows no line while scanning", () => {
    expect(panel(mutating({ scanning: true })).estimate).toBeNull();
  });

  it("reads the figure and a hover for exactly what the button runs", () => {
    const model = panel(mutating());

    expect(model.estimate?.text).toBe("About 3 min");
    expect(model.estimate?.title).toBe(
      "Structural analysis: <1 min (3 files at recent pace)\nMutation: 3 min (3 functions at recent pace)",
    );
  });

  it("reads No estimate until this repository has been scanned with no history", () => {
    expect(panel(mutating({ history: undefined })).estimate?.text).toBe(
      "No estimate until this repository has been scanned",
    );
  });

  it("names a ticked sensor with no history", () => {
    const model = panel(
      mutating({
        ticks: {
          describe: false,
          ticked: [],
          armed: ["mutation", "crap"],
          onlyView: false,
          suites: {},
          folds: [],
        },
      }),
    );

    expect(model.estimate?.text).toBe(
      "About 3 min, plus C.R.A.P.: no estimate yet",
    );
    expect(model.estimate?.title).toContain("C.R.A.P.: no estimate yet");
  });

  it("names Mutation's estimate as unavailable with the reason when its planned-work call failed, never as no estimate", () => {
    const model = panel(
      mutating({
        work: {},
        workUnavailable: { mutation: "the service stopped" },
      }),
    );

    expect(model.estimate?.text).toContain(
      "Mutation: estimate unavailable: the service stopped",
    );
    expect(model.estimate?.title).toContain(
      "Mutation: estimate unavailable: the service stopped",
    );
  });

  it("changes with the scope, through the files the plan gives Mutation", () => {
    const view = { name: null, modules: ["a.py"] };
    const whole = panel(mutating({ mode: "rescan", view }));
    const scoped = panel(
      mutating({
        mode: "rescan",
        view,
        work: toPerform(1),
        ticks: { ...mutating().ticks, onlyView: true },
      }),
    );

    expect(whole.planned?.work.mutation).toBe(3);
    expect(scoped.planned?.work.mutation).toBe(1);
    expect(whole.estimate?.title).toContain("3 functions at recent pace");
    expect(scoped.estimate?.title).toContain("1 function at recent pace");
  });

  it("changes with the mode through the files to describe", () => {
    const base = mutating({
      ticks: { ...mutating().ticks, describe: true },
      lines: { modules: ["a.py", "b.py", "c.py"] },
      descriptions: descriptionsOf(
        ["a.py", "b.py", "c.py"],
        (id) =>
          (CURRENT[id] as ResponsibilityState).kind as "current" | "missing",
      ),
    });
    const bring = panel(base);
    const full = panel({ ...base, mode: "rescan" });

    expect(bring.planned?.work.describe).toBe(1);
    expect(full.planned?.work.describe).toBe(3);
  });
});

describe("unregistered plugins", () => {
  const ONLY_CRAP = "sensors:\n  crap: {}\n";
  const ticks = (over: Partial<PanelInput["ticks"]> = {}) => ({
    ...input().ticks,
    ...over,
  });

  it("shows no row for a null config with no installed list, and plans nothing by default", () => {
    const model = scanPanel(
      input({
        config: null,
        registeredSensors: [],
        describerRegistered: false,
        installed: { status: "unavailable", reason: "none" },
        ticks: ticks({ describe: true, ticked: null, armed: [] }),
      }),
    );

    expect(model.rows.map((row) => row.key)).toEqual([]);

    const rows = rowSensors(null, LIST, []);
    const { plan } = phasesFor(ticks({ describe: false, ticked: null }), rows);

    expect(plan.sense).toEqual(["structure"]);
    expect(plan.describe).toBe(false);
  });

  it("carries describe through when a describer is registered", () => {
    const model = scanPanel(input({ ticks: ticks({ describe: true }) }));

    expect(model.rows.find((row) => row.key === "describe")).toMatchObject({
      tickable: true,
      ticked: true,
    });
    expect(model.planned?.plan.describe).toBe(true);
  });

  it("reads describerRegistered from the registry reply", () => {
    const withRow = (registered: boolean, config: string | null) =>
      scanPanel(
        input({
          config: config === null ? null : configOf(config),
          describerRegistered: registered,
          ticks: ticks({ describe: true }),
        }),
      );

    expect(
      withRow(true, ONLY_CRAP).rows.some((row) => row.key === "describe"),
    ).toBe(true);
    expect(
      withRow(false, CONFIG).rows.some((row) => row.key === "describe"),
    ).toBe(false);
    expect(withRow(false, CONFIG).planned?.plan.describe ?? false).toBe(false);
  });

  it("keeps every tick and drops describe only when no describer is registered", () => {
    const given = ticks({
      describe: true,
      ticked: ["alpha", "beta"],
      armed: ["crap", "mutation"],
      onlyView: true,
      folds: ["crap", "mutation"],
      suites: {
        crap: { ticked: ["unit"], known: ["unit"] },
        mutation: { ticked: ["unit"], known: ["unit"] },
      },
    });

    expect(effectiveTicks(given, true)).toEqual(given);
    expect(effectiveTicks(given, false)).toEqual({ ...given, describe: false });
  });
});

describe("the mode shown while a scan runs", () => {
  it("is the mode of the in-flight plan, not the chosen one", () => {
    const full = scanPanel(
      input({ scanning: true, mode: "bring", runMode: "rescan" }),
    );
    const incremental = scanPanel(
      input({ scanning: true, mode: "rescan", runMode: "bring" }),
    );

    expect(full.mode.value).toBe("rescan");
    expect(incremental.mode.value).toBe("bring");
  });

  it("is the chosen mode when nothing is running", () => {
    expect(
      scanPanel(input({ scanning: false, mode: "bring", runMode: "rescan" }))
        .mode.value,
    ).toBe("bring");
  });
});

describe("opensScanPanel", () => {
  it.each([
    ["files", "scan", true],
    [null, "scan", true],
    ["findings", "scan", true],
    ["scan", "scan", false],
    ["scan", "files", false],
    ["files", "files", false],
    ["scan", null, false],
    [null, null, false],
  ] as const)("reads %s to %s as opens: %s", (previous, current, expected) => {
    expect(opensScanPanel(previous, current)).toBe(expected);
  });
});

describe("plannedMsOf", () => {
  it("keeps_the_parts_with_a_figure_including_zero_and_drops_those_with_none", () => {
    expect(
      plannedMsOf([
        { key: "crap", ms: 40_000 },
        { key: "mutation", ms: null },
        { key: "duplication", ms: 0 },
      ]),
    ).toEqual({ crap: 40_000, duplication: 0 });
  });
});
