import { scanHistory } from "@recognizer/core";
import REASONS from "../../../fixtures/sensor-reasons/states.json";
import { readRunRecordFiles } from "../../cli/src/serve/refusals";
import { type Program, sensorProgram } from "../../cli/test/support/index";
import { describerManifestText } from "../../cli/test/support/manifest-text";
import { collectFacts, FAKE_WORKER, here } from "../src/look-page";
import { untilHolds } from "./app-harness";
import { appSensor } from "./in-process-root";
import {
  type Diagnosis,
  digestOf,
  editedAfterScan,
  failingProgram,
  Gate,
  heldProgram,
  type LookScenario,
  type LookStage,
  lookRoots,
  scanProgram,
} from "./look-root";

export type Root = Parameters<LookStage["run"]>[0];

const settled = async (
  root: { service: Parameters<typeof untilHolds>[0] },
  promise: Promise<unknown>,
  limitMs = 600_000,
  label = "the call to settle",
) => {
  let done = false;

  void promise.then(() => {
    done = true;
  });
  await untilHolds(
    root.service,
    () => (done ? true : undefined),
    limitMs,
    label,
  );
};

const A_TEXT = "def f():\n    return 1\n\n\ndef g():\n    return 2\n";
const B_TEXT = "def h():\n    return 3\n";
const HA = digestOf(A_TEXT);
const HB = digestOf(B_TEXT);
const HC = "c".repeat(64);
const IDS = ["app/a.py", "app/b.py"];
const member = (name: string, line: number) => ({
  name,
  kind: "function",
  exported: true,
  line,
  params: [],
  returns: "int",
});
const REPOSITORY_FILES: Record<string, string> = {
  "api/package.json": JSON.stringify({ name: "@sample/api", type: "module" }),
  "api/src/a.ts": "export const a = 1;\n",
  "package.json": JSON.stringify({ private: true, workspaces: ["api"] }),
};

const SCAN = {
  commit: "cur1234",
  modified: false,
  files: [
    { path: IDS[0], hash: HA },
    { path: IDS[1], hash: HB },
    ...Object.entries(REPOSITORY_FILES).map(([path, text]) => ({
      path,
      hash: digestOf(text),
    })),
  ],
  modules: [
    { id: IDS[0], kind: "module", members: [member("f", 1), member("g", 5)] },
    { id: IDS[1], kind: "module", members: [member("h", 1)] },
  ],
  edges: [{ from: IDS[0], to: IDS[1], kind: "depends", line: 1, names: ["X"] }],
  foreign: [],
};

const SENSORS =
  "sensors:\n  crap: {}\n  mutation: {}\n" +
  ["tally", "alpha", "beta"].map((name) => `  ${name}: {}\n`).join("");
const CONFIG = SENSORS;
const SUITE_CONFIG = `${CONFIG}tests:
  - name: unit
    language: python
    directory: tests/unit
    command: pytest
    coverage: { path: coverage.xml, format: lcov }
  - name: a-suite-with-a-very-long-name-indeed
    language: python
    directory: tests/long
    command: pytest
    coverage: { path: coverage.xml, format: lcov }
  - name: web
    language: typescript
    directory: web
    runner: vitest
    command: vitest
    coverage: { path: coverage/lcov.info, format: lcov }
`;

const withManifest =
  (program: Program, patch: Record<string, unknown>): Program =>
  (call) => {
    const result = program(call);

    if (call.args[0] !== "manifest") {
      return result;
    }

    const manifest = JSON.parse((result as { stdout: string }).stdout);

    return {
      ...(result as object),
      stdout: JSON.stringify({ ...manifest, ...patch }),
    } as never;
  };

const crapProgram = (): Program =>
  withManifest(
    appSensor("crap", true, false, () => HA),
    {
      description: "Runs the tests with coverage.",
      expansion: "C.R.A.P.: Change Risk Anti-Patterns.",
      planned_work: undefined,
    },
  );
const mutationProgram = (): Program =>
  withManifest(
    appSensor("mutation", true, false, () => HA),
    {
      description: "Mutates and tests.",
      expansion: undefined,
      scoped: true,
      log_path: ".recognizer/cache/coverage/last-run.log",
    },
  );
const plain = (name: string, program: Program): Program =>
  withManifest(program, {
    display: name,
    description: `Runs ${name}.`,
    expansion: undefined,
  });
const commandSensors = (
  by: Record<string, Program> = {},
): Record<string, Program> =>
  Object.fromEntries(
    ["tally", "alpha", "beta"].map((name) => [
      `recognizer-sense-${name}`,
      plain(name, by[name] ?? sensorProgram(name)),
    ]),
  );
const stamping =
  (name: string, program: Program): Program =>
  (call) => {
    const result = program(call);

    if (call.args[0] !== "run") {
      return result;
    }

    const at = (flag: string) => call.args[call.args.indexOf(flag) + 1] ?? "";

    return Promise.resolve(result).then((done) => {
      if (done.status === 0) {
        call.files.writeFile(
          at("--output"),
          findingsDoc(name, CURRENT)(at("--commit")),
        );
      }

      return done;
    });
  };
const unknownStructure = (): Program => {
  const base = appSensor("structure", false, false, () => HA);

  return (call) => {
    const result = base(call);

    if (call.args[0] !== "run") {
      return result;
    }

    const at = (flag: string) => call.args[call.args.indexOf(flag) + 1] ?? "";

    return Promise.resolve(result).then((done) => {
      if (done.status === 0) {
        call.files.writeFile(
          at("--output"),
          findingsDoc("structure", CURRENT, UNKNOWN_PYTHON)(at("--commit")),
        );
      }

      return done;
    });
  };
};
const describerLine: Program = () => ({
  started: true,
  status: 0,
  stdout: "Does a thing.\n",
  stderr: "",
});
const describerProgram =
  (given?: Program): Program =>
  (call) =>
    call.args[0] === "manifest"
      ? {
          started: true,
          status: 0,
          stdout: describerManifestText("v1"),
          stderr: "",
        }
      : call.args[0] === "run"
        ? (given ?? describerLine)(call)
        : { started: true, status: 0, stdout: "1\n", stderr: "" };

type Made = {
  config?: string;
  files?: LookScenario["files"];
  programs?: Record<string, Program>;
  ticks?: Record<string, unknown>;
  sensors?: Record<string, Program>;
  describer?: Program;
  rest?: Partial<LookScenario>;
};

const TICKS = { describe: false, analysis: true, ticked: [] as string[] };

const made = (one: Made = {}): LookScenario => ({
  config: one.config ?? CONFIG,
  files: {
    "app/a.py": A_TEXT,
    "app/b.py": B_TEXT,
    ...one.files,
  },
  programs: {
    "recognizer-scan-typescript": scanProgram(SCAN),
    "recognizer-sense-crap": crapProgram(),
    "recognizer-sense-mutation": mutationProgram(),
    ...commandSensors(one.sensors),
    "recognizer-describe-fake": describerProgram(one.describer),
    ...one.programs,
  },
  ticks: { ...TICKS, ...one.ticks },
  ...one.rest,
});

const findingsDoc =
  (
    name: string,
    inputs: Record<string, string>,
    extra: Record<string, unknown> = {},
  ) =>
  (commit: string) =>
    JSON.stringify({
      findings_version: 1,
      sensor: { name, version: "1" },
      commit,
      modified: false,
      settings: {},
      inputs,
      findings: [],
      ...extra,
    });
const CURRENT = { [IDS[0] as string]: HA, [IDS[1] as string]: HB };
const resultFile = (name: string) => `.recognizer/cache/findings/${name}.json`;
const UNKNOWN_PYTHON = {
  unknown_files: { languages: ["python"], files: ["app/a.py", "app/b.py"] },
};
const current = (name: string, extra: Record<string, unknown> = {}) => ({
  [resultFile(name)]: findingsDoc(name, CURRENT, extra),
});
const unavailable: Program = () => ({
  started: false,
  status: 127,
  stdout: "",
  stderr: "recognizer is not installed",
});
const isoAgo = (ms: number) => new Date(Date.now() - ms).toISOString();
const REPORT = (_commit: string) =>
  JSON.stringify({
    findings_version: 1,
    sensor: { name: "review", version: "reported" },
    commit: "feed123abc",
    modified: false,
    settings: {},
    reported_at: isoAgo(3 * 60000),
    findings: [],
  });

const rewriteConfig = (name: string, text: string): LookStage => ({
  name,
  run: async (root: Root) => {
    const events = () =>
      root.lines.filter((line) => typeof line.id !== "number").length;
    const before = events();

    root.io.files.writeFile(`${root.repository}/.recognizer/config.yaml`, text);

    await untilHolds(
      root.service,
      () => (events() === before ? undefined : true),
      60_000,
      "an unnumbered line",
    );
  },
});

const SCENARIOS1 = (): Record<string, LookScenario> => ({
  plain: made(),
  blank: made({
    programs: {
      "recognizer-scan-typescript": scanProgram({
        modules: [],
        files: [],
        edges: [],
      }),
    },
    rest: {},
  }),
  reopened: made({ ticks: { describe: true, ticked: ["tally", "crap"] } }),
  down: made({
    programs: {
      "recognizer-sense-crap": unavailable,
      "recognizer-sense-mutation": unavailable,
    },
  }),
  report: made({
    files: { [resultFile("review")]: REPORT },
    rest: {
      stages: [
        { name: "idle", run: async () => {} },
        {
          name: "cleared",
          run: async (root: Root) => {
            const explorer = root.view.explorer();

            await explorer?.host.port.clearResults("review");
            explorer?.host.refresh();
            await explorer?.reloadSensors();
          },
        },
      ],
    },
  }),
  badConfig: made({
    rest: {
      stages: [
        { name: "idle", run: async () => {} },
        rewriteConfig(
          "broken",
          CONFIG.replace("crap: {}", "crap:\n    timeout_factor: 2"),
        ),
      ],
    },
  }),
});
const DESCRIBED = JSON.stringify({
  schema_version: 1,
  modules: Object.fromEntries(
    [
      [IDS[0], HA],
      [IDS[1], HB],
    ].map(([id, hash]) => [
      id,
      {
        line: "Does a thing.",
        source_hash: hash,
        describer: [
          "/fake-bin/recognizer-describe-fake",
          "run",
          "--model",
          "{model}",
          "{request}",
        ],
        version: "v1",
      },
    ]),
  ),
});
const ALL_CURRENT = {
  ...current("crap"),
  ...current("mutation"),
  ...current("tally"),
  ...current("alpha"),
  ...current("beta"),
  ".recognizer/responsibilities.json": DESCRIBED,
};

const runToEnd = async (root: Root) => {
  const host = await untilHolds(root.service, () => root.view.explorer()?.host);

  await settled(root, host.run(null));
  await untilHolds(
    root.service,
    () => (host.running() ? undefined : true),
    400_000,
    "the run to end",
  );
  await linger(root);
};

const RAN: LookStage[] = [
  { name: "idle", run: async () => {} },
  { name: "ran", run: runToEnd },
];

const failingRun = (key: string, gate: Gate, reason?: string): LookStage[] => [
  { name: "idle", run: async () => {} },
  {
    name: "ran",
    run: async (root: Root) => {
      const host = await hostOf(root);

      const ran = host.run(null);

      await untilPlugin(root, key, "running");
      gate.open();
      await finish(root, host, ran);

      if (reason !== undefined) {
        await untilHolds(
          root.service,
          () =>
            root.lines.some((line) => JSON.stringify(line).includes(reason))
              ? true
              : undefined,
          60_000,
          `the failure reason "${reason}" to be recorded`,
        );
      }
    },
  },
];

const failing = (
  name: string,
  diagnosis?: Diagnosis,
  reason?: string,
): Made => {
  const gate = held();
  const wrap = (program: Program) =>
    heldProgram(failingProgram(program, diagnosis, reason), gate);

  return {
    ticks: { ticked: [name] },
    rest: { stages: failingRun(name, gate, reason) },
    ...(name === "crap" || name === "mutation"
      ? {
          programs: {
            [`recognizer-sense-${name}`]: wrap(
              name === "crap" ? crapProgram() : mutationProgram(),
            ),
          },
        }
      : { sensors: { [name]: wrap(sensorProgram(name)) } }),
  };
};

const flakyScanner = (gate: Gate): Program => {
  const base = scanProgram(SCAN);
  const failing: Program = (call) =>
    call.args[0] !== "run"
      ? base(call)
      : { started: true, status: 2, stdout: "", stderr: "scanner broke" };
  const held = heldProgram(failing, gate);
  let runs = 0;

  return (call) => {
    if (call.args[0] === "run") {
      runs += 1;
    }

    return runs <= 1 ? base(call) : held(call);
  };
};

const scannerFailing = (): Made => {
  const gate = new Gate();

  return {
    programs: { "recognizer-scan-typescript": flakyScanner(gate) },
    ticks: { analysis: true },
    rest: {
      plans: [{ mode: "rescan", ticks: { analysis: true } }],
      stages: [
        { name: "idle", run: async () => {} },
        {
          name: "ran",
          run: async (root: Root) => {
            const host = await hostOf(root);

            root.io.files.writeFile(
              `${root.repository}/app/a.py`,
              "def f():\n    return 9\n",
            );
            const seen = new Set(runRecords(root).map((one) => one.run_id));

            gate.hold();

            const ran = host.run(null);

            gate.open();
            await finish(root, host, ran);
            await untilHolds(
              root.service,
              () =>
                runRecords(root).some(
                  (one) => !seen.has(one.run_id) && one.phase !== "running",
                )
                  ? true
                  : undefined,
              60_000,
              "the failed run's record",
            );
          },
        },
      ],
    },
  };
};

const moduleFailing = (): Made => {
  const gate = held();

  return {
    ticks: { describe: true, analysis: false },
    describer: (call) =>
      (async () => {
        await Promise.race([gate.wait(), call.whenKilled()]);

        return { started: true, status: 1, stdout: "", stderr: "no describer" };
      })(),
    rest: { stages: failingRun("describe", gate) },
  };
};

const SCENARIOS2 = (): Record<string, LookScenario> => ({
  freshPartial: made({
    files: {
      ...ALL_CURRENT,
      ...{
        [resultFile("crap")]: findingsDoc("crap", {
          [IDS[0] as string]: HA,
          [IDS[1] as string]: HC,
        }),
      },
    },
  }),
  freshComplete: made({ files: ALL_CURRENT }),
  crapRed: made({
    files: current("crap", { diagnosis: REASONS["crap-tests-failed"] }),
  }),
  crapNoCov: made({
    files: current("crap", { diagnosis: REASONS["crap-no-coverage"] }),
  }),
  crapNoRun: made(failing("crap", REASONS["crap-no-runner"])),
  mutationRed: made(failing("mutation", REASONS["mutation-tests-failing"])),
  mutationNoCov: made(failing("mutation", REASONS["mutation-no-coverage"])),
  plainFail: made(failing("crap")),
  failed: made(failing("tally", undefined, "broke")),
  moduleFail: made(moduleFailing()),
  commandFail: made({
    rest: { stages: [{ name: "idle", run: async () => {} }] },
  }),
  scannerFail: made(scannerFailing()),
});
const pluginsOf = (root: Root): { name: string; state: string }[] => {
  const states = (root.lines as Record<string, unknown>[]).filter(
    (line) => typeof line.state === "object" && line.state !== null,
  );
  const run = (
    states[states.length - 1]?.state as
      | { run?: { plugins?: { name: string; state: string }[] } | null }
      | undefined
  )?.run;

  return run?.plugins ?? [];
};

const untilPlugin = async (root: Root, name: string, state: string) => {
  await untilHolds(
    root.service,
    () =>
      pluginsOf(root).some((one) => one.name === name && one.state === state)
        ? true
        : undefined,
    600_000,
    `${name} to reach ${state}`,
  );
};

const hostOf = (root: Root) =>
  untilHolds(root.service, () => root.view.explorer()?.host);

const finish = async (
  root: Root,
  host: { running(): boolean },
  pending?: Promise<void>,
) => {
  if (pending !== undefined) {
    await settled(root, pending);
  }

  await untilHolds(
    root.service,
    () => (host.running() ? undefined : true),
    600_000,
    "the run to end",
  );
  await linger(root);
};

const runRecords = (root: Root) =>
  (root.lines as Record<string, unknown>[])
    .map((line) => line.run)
    .filter(
      (run): run is { run_id: string; phase?: string } =>
        typeof run === "object" && run !== null && "run_id" in run,
    );

const linger = (root: Root) =>
  untilHolds(
    root.service,
    () => {
      const records = runRecords(root);
      const last = records[records.length - 1];

      return last !== undefined && last.phase !== "running" ? true : undefined;
    },
    60_000,
    "the run record to show the run ended",
  );

const begun = new WeakMap<Root, Promise<void>>();

const begin = (root: Root, host: { run(modules: null): Promise<void> }) => {
  begun.set(root, host.run(null));
};

const describerHolding =
  (gate: Gate): Program =>
  (call) =>
    (async () => {
      await Promise.race([gate.wait(), call.whenKilled()]);

      if (call.killed) {
        return { started: true, status: 143, stdout: "", stderr: "" };
      }

      return describerLine(call);
    })();

const held = () => {
  const gate = new Gate();

  gate.hold();

  return gate;
};

const heldRun = () => {
  const describing = held();
  const crap = held();
  const tally = held();
  const answers: Record<string, unknown> = {};

  return made({
    ticks: { describe: true, analysis: true, ticked: ["tally", "crap"] },
    describer: describerHolding(describing),
    sensors: {
      tally: heldProgram(stamping("tally", sensorProgram("tally")), tally),
    },
    programs: {
      "recognizer-sense-crap": heldProgram(
        stamping("crap", crapProgram()),
        crap,
      ),
    },
    rest: {
      answers,
      plans: [
        {
          ticks: {
            describe: true,
            analysis: true,
            ticked: ["tally", "crap"],
          },
        },
      ],
      stages: [
        { name: "idle", run: async () => {} },
        {
          name: "describing",
          run: async (root) => {
            begin(root, await hostOf(root));
            await untilPlugin(root, "describe", "running");
          },
        },
        {
          name: "second",
          run: async (root) => {
            const second = await root.second();
            const id = second.send("scan.start", {
              repository: root.repository,
              describe: false,
              analysis: false,
              sense: [],
              modules: null,
              suites: {},
              plannedMs: {},
            });
            const line = await second.until(() =>
              second.lines.find((one) => "outcome" in one),
            );
            answers["scan.second"] = {
              outcome: line.outcome,
              otherLines: second.lines.filter(
                (one) => !("outcome" in one) && one.id !== id,
              ).length,
            };
          },
        },
        {
          name: "afterDescribe",
          run: async (root) => {
            describing.open();
            await untilPlugin(root, "crap", "running");
          },
        },
        {
          name: "afterDuplication",
          run: async (root) => {
            crap.open();
            await untilPlugin(root, "crap", "finished");
          },
        },
        {
          name: "done",
          run: async (root) => {
            tally.open();
            await finish(root, await hostOf(root), begun.get(root));
          },
        },
      ],
    },
  });
};

const stopping = () => {
  const gate = held();

  return made({
    ticks: { describe: true },
    describer: describerHolding(gate),
    rest: {
      stages: [
        { name: "idle", run: async () => {} },
        {
          name: "describing",
          run: async (root) => {
            begin(root, await hostOf(root));
            await untilPlugin(root, "describe", "running");
          },
        },
        {
          name: "stopped",
          run: async (root) => {
            const host = await hostOf(root);
            const stopped = host.stop();

            await finish(
              root,
              host,
              Promise.all([stopped, begun.get(root)]).then(() => {}),
            );
          },
        },
      ],
    },
  });
};

const SUITE_NAMES = ["unit", "a-suite-with-a-very-long-name-indeed", "web"];
const suiteDoc = (name: string) => (commit: string) =>
  JSON.stringify({
    findings_version: 2,
    sensor: { name, version: "1" },
    commit,
    modified: false,
    settings: {},
    inputs: {},
    findings: [],
    suites: [
      { name: "unit", status: "ok", ran_at: isoAgo(3 * 3600000) },
      {
        name: "a-suite-with-a-very-long-name-indeed",
        status: "failed",
        ran_at: isoAgo(2 * 86400000),
        reason: "coverage unavailable",
      },
      { name: "web", status: "never", ran_at: null },
    ],
  });
const SUITE_FILES = {
  [resultFile("crap")]: suiteDoc("crap"),
  [resultFile("mutation")]: suiteDoc("mutation"),
};
const ALL_SUITES = {
  analysis: true,
  armed: ["crap"],
  suites: { crap: { ticked: SUITE_NAMES, known: SUITE_NAMES } },
};
const suites = (ticks: Record<string, unknown> = {}, ran = false): Made => ({
  config: SUITE_CONFIG,
  files: SUITE_FILES,
  ticks,
  ...(ran ? { rest: { stages: RAN } } : {}),
});

const ONE_SUITE_CONFIG = `${CONFIG}tests:
  - name: unit
    language: python
    directory: tests/unit
    command: pytest
    coverage: { path: coverage.xml, format: lcov }
`;

const STALE_CONFIG = `${CONFIG}tests:
  - name: app-suite
    language: python
    directory: app
    command: pytest
    coverage: { path: coverage.xml, format: lcov }
  - name: tools-suite
    language: python
    directory: tools
    command: pytest
    coverage: { path: coverage.xml, format: lcov }
`;
const staleDoc = (commit: string) =>
  JSON.stringify({
    findings_version: 2,
    sensor: { name: "crap", version: "1" },
    commit,
    modified: false,
    settings: {},
    inputs: { [IDS[0] as string]: HC, [IDS[1] as string]: HB },
    findings: [],
    suites: [
      { name: "app-suite", status: "ok", ran_at: isoAgo(3 * 3600000) },
      { name: "tools-suite", status: "ok", ran_at: isoAgo(3 * 3600000) },
    ],
  });

const FAILED_AT = "2026-11-02T09:00:00.000Z";
const runRecord = (diagnosis: unknown) =>
  JSON.stringify({
    log_version: 1,
    kind: "sense",
    started: FAILED_AT,
    finished: FAILED_AT,
    by: "ken",
    arguments: [],
    outcome: "failed",
    exit: 1,
    entries: [
      {
        name: "crap",
        command: ["node", "x.mjs"],
        status: 1,
        outcome: "failed",
        duration_ms: 1,
        stderr: "",
        reason: "tests failed",
        diagnosis,
      },
    ],
  });
const RECORD_PATH = ".recognizer/cache/log/20261102T090000000Z-sense.json";
const restart = (record: unknown | null, reportedAt: string): Made => ({
  files: {
    ...current("crap", { reported_at: reportedAt }),
    ...(record === null ? {} : { [RECORD_PATH]: runRecord(record) }),
  },
});
const msAfter = (ms: number) =>
  new Date(Date.parse(FAILED_AT) + ms).toISOString();

const SCENARIOS3 = (): Record<string, LookScenario> => ({
  scope: made({
    rest: {
      stages: RAN,
      plans: [
        {
          ticks: { analysis: true, armed: ["mutation"], onlyView: true },
          scope: ["app/a.py"],
        },
        { ticks: { analysis: true, armed: ["mutation"] }, scope: null },
      ],
    },
  }),
  scopeEmpty: made({ ticks: { onlyView: true } }),
  changed: made({
    rest: {
      changed: ["app/a.py"],
      stages: [
        { name: "before", run: async () => {} },
        editedAfterScan("edited", { "app/a.py": "def f():\n    return 2\n" }),
      ],
    },
  }),
  running: heldRun(),
  stopping: stopping(),
  suites: made(suites()),
  suitesTicked: made({
    ...suites(
      {
        ticked: ["crap"],
        suites: {
          crap: { ticked: ["unit"], known: SUITE_NAMES },
        },
      },
      true,
    ),
    rest: {
      stages: RAN,
      plans: [
        { mode: "bring", ticks: ALL_SUITES },
        { mode: "rescan", ticks: ALL_SUITES },
        {
          ticks: {
            analysis: true,
            armed: ["crap"],
            suites: { crap: { ticked: ["unit"], known: SUITE_NAMES } },
          },
        },
      ],
    },
  }),
  suitesRan: made(suites({}, true)),
  suiteAdded: made({
    rest: {
      stages: [
        { name: "idle", run: async () => {} },
        rewriteConfig("suiteAdded", ONE_SUITE_CONFIG),
      ],
    },
  }),
  suitesStale: made({
    config: STALE_CONFIG,
    files: { [resultFile("crap")]: staleDoc },
  }),
  refused: made(restart(REASONS["mutation-tests-failing"], msAfter(-1000))),
  okNewer: made(restart(null, msAfter(-1000))),
  copy: made(restart(REASONS["crap-no-coverage"], msAfter(-1000))),
  none: made(restart(null, msAfter(-1000))),
  older: made(restart(REASONS["mutation-tests-failing"], msAfter(1000))),
  tie: made(restart(REASONS["mutation-tests-failing"], msAfter(0))),
});

const HISTORY_RECORD = JSON.stringify({
  log_version: 1,
  kind: "scan",
  started: "2026-11-03T09:00:00.000Z",
  finished: "2026-11-03T09:10:00.000Z",
  by: "ken",
  arguments: [],
  outcome: "ok",
  exit: 0,
  structure_ms: 6000,
  phases: [
    {
      phase: "sense",
      entries: [
        {
          name: "mutation",
          command: ["x"],
          status: 0,
          outcome: "ok",
          stderr: "",
          duration_ms: 160000,
          modules: 2,
          fixed_ms: 100000,
          work: { unit: "functions", performed: 2 },
        },
      ],
    },
  ],
});

const withWork =
  (program: Program, performed: number): Program =>
  (call) =>
    call.args.includes("--work")
      ? {
          started: true,
          status: 0,
          stdout: JSON.stringify({
            gaps: [],
            work: { unit: "functions", to_perform: performed, reusable: 0 },
          }),
          stderr: "",
        }
      : program(call);

const estimateScenario = (): LookScenario => {
  const answers: Record<string, unknown> = {};
  const base = made({
    files: {
      ".recognizer/cache/log/20261103T090000000Z-scan.json": HISTORY_RECORD,
    },
    programs: {
      "recognizer-sense-mutation": withWork(mutationProgram(), 2),
    },
  });

  return {
    ...base,
    answers,
    plans: [
      { ticks: { analysis: true, armed: ["mutation"] } },
      { ticks: { analysis: true, armed: [] } },
    ],
    stages: [
      { name: "idle", run: async () => {} },
      {
        name: "answers",
        run: async (root: Root) => {
          answers["sensor.work"] = await root.service.call("sensor.work", {
            repository: root.repository,
            sensor: "mutation",
          });
          answers["scan.history"] = scanHistory(
            readRunRecordFiles(root.io, root.repository),
          );
        },
      },
    ],
  };
};

const SCENARIOS4 = (): Record<string, LookScenario> => ({
  bare: made({ config: "sensors: {}\n" }),
  timed: estimateScenario(),
  partlyChecked: made({
    programs: { "recognizer-scan-typescript": scanProgram(SCAN, ["python"]) },
  }),
  typescriptOnly: made({
    files: {
      ...current("structure", UNKNOWN_PYTHON),
    },
    programs: {
      "recognizer-scan-typescript": scanProgram(SCAN, ["typescript"]),
      "recognizer-sense-structure": unknownStructure(),
    },
  }),
  edited: made({
    rest: {
      stages: [
        { name: "idle", run: async () => {} },
        rewriteConfig("edited", `${CONFIG}# touched\n`),
      ],
    },
  }),
});

export const SCENARIOS = (): Record<string, LookScenario> => ({
  ...SCENARIOS1(),
  ...SCENARIOS2(),
  ...SCENARIOS3(),
  ...SCENARIOS4(),
});
const HARNESS = (recordings: unknown, extra: unknown) => `
window.addEventListener("unhandledrejection", (e) => { window.__rej = String(e.reason && e.reason.message || e.reason).slice(0, 400); });
window.addEventListener("error", (e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + (e.error && e.error.stack)); });
import { drawRecording } from ${JSON.stringify(here("../test/look-draw.ts"))};
import { pageAnswers } from ${JSON.stringify(here("../test/look-answers.ts"))};
import { until as waitUntil, changed } from ${JSON.stringify(here("../test/look-until.ts"))};
import { afterTickChanges } from "@recognizer/core";
import REASONS from ${JSON.stringify(here("../../../fixtures/sensor-reasons/states.json"))};
import { PANEL_LIMITS } from ${JSON.stringify(here("panel-widths.ts"))};
import { icon as drawIcon } from ${JSON.stringify(here("../src/icons.ts"))};
${FAKE_WORKER}

const recordings = ${JSON.stringify(recordings)};
const extra = ${JSON.stringify(extra)};
const clock = { offset: 0, pin: null };
const realNow = Date.now.bind(Date);
Date.now = () => (clock.pin === null ? realNow() : clock.pin) + clock.offset;
const ageTicks = [];
const realSetInterval = window.setInterval.bind(window);
window.setInterval = (fn, ms, ...rest) => (ms === 60000 && ageTicks.push(fn), realSetInterval(fn, ms, ...rest));
const gates = [];
const heldCount = () => gates.reduce((n, g) => n + g.waiting, 0);
const diagnose = () => (window.__lookDbg ? window.__lookDbg() : "") + " :: " + (document.querySelector(".scan-panel")?.textContent || "").slice(0, 400) + " :: " + (document.querySelector(".footer")?.textContent || "").slice(0, 200);
function until(ready, what) { return waitUntil(ready, what, diagnose); }
const started = (m) => until(() => m.starts().length > 0, "the start request");
const idle = (m) => until(() => m.q(".scan-run") !== null && m.q(".scan-stop") === null, "the Scan button after the run");
const runnable = (m) => until(() => m.q(".scan-run") !== null, "the Scan button");
const startsReach = (m, n) => until(() => m.starts().length >= n, "start request " + n);
const heldReaches = (gate) => until(() => gate.seen >= 1, "the held request");
const quiet = async (m) => { await new Promise((resolve) => setTimeout(resolve, 0)); await until(() => m.pending() === 0, "the app to go quiet"); };
const tick = async () => { await new Promise((resolve) => setTimeout(resolve, 0)); await until(() => live === null || live.pending() - heldCount() <= 0, "the app to go quiet"); };
let lastQ = "";
let current = null;
let alignedRun = false;
const alignToRecording = () => {
  if (alignedRun || current === null) return;
  alignedRun = true;
  const begun = current.events
    .filter((e) => e.run && e.run.phase === "running")
    .map((e) => Date.parse(e.run.started_at))
    .filter((n) => !Number.isNaN(n));
  if (begun.length > 0) { clock.pin = Math.min(...begun) - 1000; clock.offset = 0; }
};
const click = (node) => { if (node && node.classList && node.classList.contains("scan-run")) alignToRecording(); if (!node) throw new Error("click on nothing after " + lastQ + " EMPTY=" + (document.querySelector(".view-empty")?.textContent) + " LIST=" + (document.querySelector(".view-list")?.textContent)); return node.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })); };
const host = document.getElementById("content");
const footerElement = document.getElementById("footer");
const facts = {};
const errors = {};
let live = null;

const q = (selector) => { lastQ = selector; return document.querySelector(selector); };
const all = (selector) => { lastQ = selector; return [...document.querySelectorAll(selector)]; };
const visible = (selector) => { const n = q(selector); return n !== null && getComputedStyle(n).display !== "none"; };
const rows = () => all(".scan-row:not(.scan-suite)").map((r) => ({ key: r.dataset.sensor, name: r.querySelector(".scan-row-label").textContent, state: r.querySelector(".scan-state-text").textContent, note: (() => { const last = r.querySelector(".scan-state").title.split(": ").pop(); return /^(stopped|skipped)/.test(last) ? last : null; })(), tone: r.querySelector(".scan-state").className.replace("scan-state", "").trim(), color: getComputedStyle(r.querySelector(".scan-state")).color, title: r.dataset.tip, ticked: r.querySelector(".scan-tick").checked, disabled: r.querySelector(".scan-tick").disabled, accent: getComputedStyle(r.querySelector(".scan-tick")).accentColor, spinner: r.querySelectorAll(".scan-state .scan-spin").length, logLink: r.querySelector(".scan-log-link")?.textContent ?? null, bar: r.querySelectorAll(".scan-bar").length }));
const text = (selector) => q(selector)?.textContent ?? "<missing " + selector + ">";
const scanLineText = () => q(".scan-line").textContent;
const footerButtons = () => all(".footer button").filter((b) => !b.closest(".message-tray, .message-toast")).map((b) => b.className);
const messages = () => all(".message-list .msg").map((m) => ({ text: m.querySelector(".msg-text").textContent, actions: [...m.querySelectorAll(".msg-act")].map((b) => b.textContent) }));
const message = (contains) => all(".message-list .msg").find((m) => m.querySelector(".msg-text").textContent.includes(contains));
const act = (contains, label) => click([...message(contains).querySelectorAll(".msg-act")].find((b) => b.textContent === label));
const setTick = async (key, checked) => { const box = q('.scan-row[data-sensor="' + key + '"] .scan-tick'); box.checked = checked; box.dispatchEvent(new Event("change", { bubbles: true })); await tick(); };
const panel = () => ({ header: q(".scan-sub").textContent, amber: q(".scan-sub .warn")?.textContent ?? null, amberColor: q(".scan-sub .warn") ? getComputedStyle(q(".scan-sub .warn")).color : null, rows: rows(), buttons: all(".scan-buttons button").map((b) => ({ text: b.textContent, disabled: b.disabled, spinner: b.querySelectorAll("svg").length })), summary: q(".summary") ? { shape: q(".summary").dataset.shape, tone: q(".summary").className.replace("summary", "").trim(), head: q(".summary-head").textContent, line: q(".summary-line")?.textContent ?? null, bar: all(".summary-bar").length, spinning: q(".summary .scan-spin") !== null } : null, rowBars: all(".scan-bar").length, strays: all(".scan-block, .scan-block-title, .sensor-add, .sensor-remove, .scan-summary, .scan-stop-button, .scan-panel h2, .scan-panel h3, .scan-extract, .scan-describe, .measure-row").length, subLines: all(".scan-row *").filter((n) => n.matches("div")).length });
const openScan = async () => { click(q(".rail-scan")); await tick(); };

async function draw(name, options = {}) {
  live?.dispose();
  host.replaceChildren();
  footerElement.replaceChildren();
  for (const old of document.querySelectorAll(".scan-tip")) old.remove();
  const recording = recordings[name];
  if (recording === undefined) throw new Error("no recording " + name);
  if (window.__dbg) {} const dbgInfo = JSON.stringify({ marks: recording.marks, events: recording.events.length, cmds: recording.commands.map((c) => c.command + ':' + (c.args.op || '')).join(',') });
  clock.pin = null;
  clock.offset = 0;
  ageTicks.length = 0;
  current = recording;
  alignedRun = false;
  const ranAt = recording.events.flatMap((e) => [e.state && e.state.structure && e.state.structure.at, e.state && e.state.run && Date.parse(e.state.run.endedAt)]).filter((n) => typeof n === "number" && !Number.isNaN(n));
  if (options.ranNow && ranAt.length > 0) { clock.pin = Math.max(...ranAt) + 1000; }
  const drawn = await drawRecording(host, recording, {
    answer: (() => { const pages = pageAnswers(recording, options.page ?? {}); const base = options.answer === undefined ? pages : (command, args) => options.answer(command, args) ?? pages(command, args); return options.fail === undefined ? base : (command, args) => command === "core_call" && options.fail.includes(args?.op) ? { error: "estimate failed" } : base(command, args); })(),
    ...(options.until === undefined ? {} : { until: options.until }),
    ...(options.hold === undefined ? {} : { hold: options.hold }),
    ...(options.carried === undefined ? {} : { carried: options.carried }),
  }).catch((e) => { throw new Error(String(e.message).slice(-100) + " REJ " + window.__rej + " DBG " + dbgInfo.slice(0, 80) + " opt " + JSON.stringify(Object.keys(options))); });
  live = drawn;
  await tick();
  const sentOf = (command) => drawn.sent().filter((one) => one.command === command);
  const allStarts = () => drawn.sent().filter((one) => one.command === "core_call" && one.args.op === "scan.start").map((one) => one.args.args);
  const boot = allStarts().length;
  const starts = () => allStarts().slice(boot);
  const writes = () => sentOf("write_scan_ticks").map((one) => one.args);
  const opened = () => sentOf("open_in_editor").map((one) => one.args.relative);
  const pending = () => drawn.pending();
  const go = async (mark) => { drawn.release(mark); await drawn.drained(); await tick(); };
  return { go, pending, drawn, q, all, visible, rows, text, scanLineText, footerButtons, messages, message, act, setTick, panel, starts, writes, opened, sentOf, openScan };
}

async function group(keys, body) {
  try { await body(); } catch (error) { for (const key of keys) errors[key] = String(error && error.stack ? error.message + " " + error.stack : error); }
}
`;
const SHARED = `
const viewJson = (commit, steps) => JSON.stringify({ schema_version: 4, description: "Shows a.", commit, steps }, null, 2) + "\\n";
const commitOf = (name) => recordings[name].loaded.scans[0].document.commit;
const gated = (op) => { const gate = { held: false, seen: 0, waiting: 0, release: () => {}, promise: null }; gate.promise = new Promise((resolve) => { gate.release = () => { gate.waiting = 0; changed(); resolve(); }; }); gate.hold = (command, args) => { if (gate.held && command === "core_call" && args.op === op) { gate.seen += 1; gate.waiting += 1; changed(); return gate.promise; } return undefined; }; gates.push(gate); return gate; };

const whyFacts = (m, key) => {
  const row = m.q('.scan-row[data-sensor="' + key + '"]');
  const hover = row.querySelector(".scan-state").title;
  const at = hover.indexOf(": ");
  const rowBox = row.getBoundingClientRect();
  const next = row.nextElementSibling;
  const nextBox = next ? next.getBoundingClientRect() : null;
  const sibling = m.q('.scan-row[data-sensor="structure"]').getBoundingClientRect();
  return {
    state: m.rows().find((r) => r.key === key).state,
    tone: m.rows().find((r) => r.key === key).tone,
    why: at < 0 ? null : hover.slice(at + 2),
    beneath: row.querySelector(".scan-why") !== null,
    log: row.querySelector(".scan-log-link")?.textContent ?? null,
    oneLine: Math.abs(rowBox.height - sibling.height) < 1,
    clear: nextBox === null ? null : nextBox.top >= rowBox.bottom - 0.5,
  };
};
const completedScan = async (name) => { const m = await draw(name); await m.openScan(); return m; };
const reasonScan = async (name, sensor) => {
  const m = await draw(name, { until: "idle" });
  await m.openScan();
  await m.setTick(sensor, true);
  await runnable(m);
  click(m.q(".scan-run"));
  await started(m);
  await m.go("ran");
  await tick(); await tick(); await tick();
  return m;
};

const foldOf = (m, sensor) => ({ open: m.all('.scan-suite[data-sensor="' + sensor + '"]').length > 0, suites: m.all('.scan-suite[data-sensor="' + sensor + '"]').map((r) => ({ name: r.dataset.suite, ticked: r.querySelector(".scan-tick").checked, state: r.querySelector(".scan-state-text").textContent })) });
const sensorRow = (m, key) => { const r = m.q('.scan-row:not(.scan-suite)[data-sensor="' + key + '"]'); const t = r.querySelector(".scan-tick"); return { ticked: t.checked, indeterminate: t.indeterminate, state: r.querySelector(".scan-state-text").textContent }; };

`;
const END = `
document.getElementById("out").textContent = btoa(unescape(encodeURIComponent(JSON.stringify({ facts, errors }))));
`;
export const eachGroup = (text: string) =>
  text.split(/^(?=await group\()/m).filter((part) => part.trim() !== "");
export const PAGE = (recordings: unknown, body: string) =>
  `${HARNESS(recordings, null)}
${SHARED}
(async () => {
${body}
${END}
})().catch((e) => { document.getElementById("out").textContent = btoa("ERR " + e.message + " " + e.stack); });
`;

export type Facts = ReturnType<typeof JSON.parse>;
type Collected = { facts: Facts; errors: Record<string, string> };
export const SHORT_AGE = /^(current|now|\d+[mhd])$/;
export const GREEN = "rgb(63, 185, 80)";
export const RED = "rgb(248, 81, 73)";
export const ACCENT = "rgb(68, 147, 248)";
export const _MUTED = "rgb(145, 152, 161)";
export const NAMES = [
  "Structural analysis",
  "Descriptions",
  "alpha",
  "beta",
  "C.R.A.P.",
  "Mutation",
  "tally",
];

export const _names = (panel: Facts) => panel.rows.map((r: Facts) => r.name);
export const states = (panel: Facts) => panel.rows.map((r: Facts) => r.state);
export const GROUPS = `

await group(["fresh", "long"], async () => {
  const a = await draw("blank");
  await a.openScan();
  facts.fresh = { ...a.panel(), order: a.all(".rail button").map((b) => b.className.split(" ")[1]), railLabel: getComputedStyle(a.q(".rail-scan"), "::after").content, files: a.visible(".tree-header"), panelOpen: a.visible(".scan-panel"), ran: a.starts().length, buttonTitle: a.q(".scan-run").title };

  const rowEls = a.all(".scan-row:not(.scan-suite)");
  const first = rowEls[0].querySelector(".scan-state");
  first.textContent = "155 files described, 34 minutes ago";
  const paneBox = a.q(".scan-panel").getBoundingClientRect();
  const paneStyle = getComputedStyle(a.q(".scan-panel"));
  const contentRight = paneBox.right - parseFloat(paneStyle.paddingRight);
  const stateBox = first.getBoundingClientRect();
  const lineHeight = parseFloat(getComputedStyle(first).lineHeight) || 16;
  const lastRow = rowEls[rowEls.length - 1];
  lastRow.dispatchEvent(new MouseEvent("mouseenter"));
  const tipBox = document.querySelector(".scan-tip").getBoundingClientRect();
  facts.long = { stateRight: stateBox.right, contentRight, lines: Math.round(stateBox.height / lineHeight), nameOverflow: rowEls[0].querySelector(".scan-row-label").scrollWidth > rowEls[0].querySelector(".scan-row-label").clientWidth, tip: { left: tipBox.left, top: tipBox.top, right: tipBox.right, bottom: tipBox.bottom }, viewport: { w: window.innerWidth, h: window.innerHeight } };
  lastRow.dispatchEvent(new MouseEvent("mouseleave"));
});

await group(["scanned", "ticked"], async () => {
  const b = await draw("plain", { ranNow: true });
  await b.openScan();
  facts.scanned = b.panel();
  await b.setTick("describe", true);
  await b.setTick("tally", true);
  await b.setTick("crap", true);
  facts.ticked = { rows: b.rows().filter((r) => r.ticked).map((r) => r.key), written: b.writes().at(-1) };
});

await group(["reopened"], async () => {
  const c = await draw("reopened");
  await c.openScan();
  facts.reopened = c.rows().filter((r) => r.ticked).map((r) => r.key);
});

await group(["down"], async () => {
  const down = await draw("down");
  await down.openScan();
  facts.down = down.rows().map((r) => ({ name: r.name, disabled: r.disabled }));
});

await group(["report", "reportCleared"], async () => {
  const rp = await draw("report", { until: "idle" });
  await rp.openScan();
  const reportRow = () => rp.q('.sensor-row.reported[data-sensor="review"]');
  facts.report = {
    names: rp.rows().map((r) => r.name),
    listCount: rp.all(".scan-row").length,
    ticks: reportRow()?.querySelectorAll("input").length ?? null,
    chip: reportRow()?.querySelector(".sensor-chip").textContent ?? "",
    commit: reportRow()?.querySelector(".sensor-commit").textContent ?? "",
    clear: reportRow()?.querySelector(".sensor-clear")?.textContent ?? "",
    afterList: reportRow() !== null && rp.all(".scan-row").at(-1).compareDocumentPosition(reportRow()) === Node.DOCUMENT_POSITION_FOLLOWING,
  };
  click(reportRow().querySelector(".sensor-clear"));
  await tick(); await tick(); await tick();
  await rp.go("cleared");
  facts.reportCleared = { removed: [...new Set(rp.sentOf("core_call").filter((one) => one.args.op === "results.clear").map((one) => one.args.args.plugin))], present: reportRow() !== null };
});

await group(["settingsError"], async () => {
  const broken = await draw("badConfig", { until: "idle" });
  await broken.openScan();
  await broken.go("broken");
  await tick(); await tick();
  const brokenRow = broken.q('.scan-row[data-sensor="crap"]');
  const reasonEl = brokenRow.querySelector(".scan-row-reason");
  const reasonBox = reasonEl.getBoundingClientRect();
  const brokenPane = broken.q(".scan-panel");
  const brokenPaneStyle = getComputedStyle(brokenPane);
  const brokenText = reasonEl.textContent;
  facts.settingsError = {
    label: brokenRow.querySelector(".scan-state-text").textContent,
    reason: brokenText,
    occurrences: brokenText.split("timeout_factor").length - 1,
    fitsRight: reasonBox.right <= brokenPane.getBoundingClientRect().right - parseFloat(brokenPaneStyle.paddingRight) + 0.5,
    unclipped: reasonEl.scrollWidth <= reasonEl.clientWidth,
    belowLabel: reasonBox.top >= brokenRow.querySelector(".scan-row-label").getBoundingClientRect().bottom - 0.5,
  };
});

`;

export const GROUPS2A = `
await group(["scopeNone","scopeUntitled","scopeUntitledOn","scopeOff","scopeOn","scopeRunning","scopeRan","scopeOffRan"], async () => {
  const start = gated("scan.start");
  const sc = await draw("scope", { until: "idle", hold: start.hold, page: { views: [{ name: "demo", text: viewJson(commitOf("scope"), [{ kind: "pick", module: "app/a.py" }]) }] } });
  await sc.openScan();
  const scopeOf = () => ({ switches: sc.all(".scan-scope").length, caption: sc.q(".scan-scope-canvas")?.textContent ?? null, on: sc.q(".scan-scope-canvas")?.getAttribute("aria-pressed") ?? null, all: sc.q(".scan-scope-all")?.textContent ?? null, disabled: sc.q(".scan-scope-canvas")?.disabled ?? null });
  const stateOf = (key) => sc.rows().find((r) => r.key === key)?.state;
  const noteOf = (key) => sc.rows().find((r) => r.key === key)?.note;
  facts.scopeNone = { scope: scopeOf(), describe: stateOf("describe") };
  click(sc.q(".rail-files"));
  await tick();
  click(sc.q(".reye"));
  await tick();
  click(sc.q(".rail-scan"));
  await tick();
  facts.scopeUntitled = { scope: scopeOf(), describe: stateOf("describe") };
  click(sc.q(".scan-scope-canvas"));
  await tick();
  facts.scopeUntitledOn = { scope: scopeOf(), describe: stateOf("describe") };
  click(sc.q(".scan-scope-all"));
  await tick();
  click(sc.q(".view-list"));
  await tick();
  const item = sc.all(".view-item").find((n) => n.querySelector(".view-item-name").textContent === "demo");
  click(item);
  await tick(); await tick();
  click(sc.q(".rail-scan"));
  await tick();
  await sc.setTick("mutation", true);
  facts.scopeOff = { scope: scopeOf(), describe: stateOf("describe"), mutation: stateOf("mutation"), mutationNote: noteOf("mutation"), crap: stateOf("crap"), duplication: stateOf("tally") };
  click(sc.q(".scan-scope-canvas"));
  await tick();
  facts.scopeOn = { scope: scopeOf(), describe: stateOf("describe"), mutation: stateOf("mutation"), mutationNote: noteOf("mutation"), crap: stateOf("crap"), duplication: stateOf("tally"), written: sc.writes().at(-1) };
  start.held = true;
  await runnable(sc);
  click(sc.q(".scan-run"));
  await heldReaches(start);
  facts.scopeRunning = scopeOf();
  start.held = false;
  start.release();
  await tick();
  await started(sc);
  await sc.go("ran");
  await tick(); await tick();
  facts.scopeRan = { modules: sc.starts().map((plan) => plan.modules), after: scopeOf() };
  click(sc.q(".scan-scope-all"));
  await tick();
  await idle(sc);
  click(sc.q(".scan-run"));
  await startsReach(sc, 2);
  facts.scopeOffRan = sc.starts().map((plan) => plan.modules);
  facts.dbgRec = recordings.scope.commands.filter((c) => c.args.op === "scan.plan").map((c) => JSON.stringify(c.args));
  facts.dbgPlans = sc.sentOf("core_call").filter((o) => o.args.op === "scan.plan" || o.args.op === "scan.start").map((o) => JSON.stringify(o.args).slice(0, 700));
});

await group(["emptyCanvas","emptyCanvasClick","idleButton","idleClick","emptyCanvasRun"], async () => {
  const em = await draw("scopeEmpty", { page: { views: [{ name: "demo", text: viewJson(commitOf("scopeEmpty"), []) }] } });
  click(em.q(".rail-files"));
  await tick();
  click(em.q(".view-list"));
  await tick();
  click(em.all(".view-item").find((n) => n.querySelector(".view-item-name").textContent === "demo"));
  await tick(); await tick();
  click(em.q(".rail-scan"));
  await tick();
  await tick(); await tick();
  const emptyScope = () => ({ canvasDisabled: em.q(".scan-scope-canvas")?.disabled ?? null, canvasTitle: em.q(".scan-scope-canvas")?.title ?? null, canvasPressed: em.q(".scan-scope-canvas")?.getAttribute("aria-pressed") ?? null, allPressed: em.q(".scan-scope-all")?.getAttribute("aria-pressed") ?? null, allDisabled: em.q(".scan-scope-all")?.disabled ?? null, caption: em.q(".scan-scope-canvas")?.textContent ?? null });
  facts.emptyCanvas = emptyScope();
  const writtenBefore = em.writes().length;
  em.q(".scan-scope-canvas").click();
  await tick();
  facts.emptyCanvasClick = { writes: em.writes().length - writtenBefore };
  const beforeIdle = { ran: em.starts().length, written: em.writes().length };
  facts.idleButton = { label: em.q(".scan-run").textContent, disabled: em.q(".scan-run").disabled, text: em.q(".scan-panel").textContent };
  em.q(".scan-run").click();
  await quiet(em);
  facts.idleClick = { ran: em.starts().length - beforeIdle.ran, written: em.writes().length - beforeIdle.written };
  click(em.q(".scan-run-mode-full"));
  await tick();
  await runnable(em);
  click(em.q(".scan-run"));
  await startsReach(em, 1);
  facts.emptyCanvasRun = { modules: em.starts().map((plan) => plan.modules), onlyView: em.writes().every((write) => write.onlyView === true) };
});

await group(["freshPartial","freshComplete","freshRescan","freshBack","layout"], async () => {
  const freshFacts = (fr) => ({ summary: fr.panel().summary, rows: fr.rows().filter((r) => r.key === "crap").map((r) => ({ state: r.state, note: r.note })), rowBars: fr.all(".scan-bar, .summary-bar").length, button: fr.q(".scan-run")?.textContent ?? null, disabled: fr.q(".scan-run")?.disabled ?? null, secondary: fr.all(".scan-secondary").length, mode: fr.q(".scan-run-mode .on")?.textContent ?? null, modeToggles: fr.all(".scan-run-mode button").map((b) => ({ text: b.textContent, pressed: b.getAttribute("aria-pressed"), disabled: b.disabled })), oldSwitch: fr.all(".scan-mode, .scan-mode-switch").length });
  const part = await draw("freshPartial");
  await part.openScan();
  await part.setTick("crap", true);
  facts.freshPartial = freshFacts(part);
  const fr = await draw("freshComplete");
  await fr.openScan();
  await fr.setTick("crap", true);
  facts.freshComplete = freshFacts(fr);
  click(fr.q(".scan-run-mode-full"));
  await tick();
  facts.freshRescan = { ...freshFacts(fr), ranBefore: fr.starts().length };
  click(fr.q(".scan-run-mode-incremental"));
  await tick();
  facts.freshBack = freshFacts(fr);
  const boxOf = (n) => n.getBoundingClientRect();
  const panelEl = fr.q(".scan-panel");
  const panelStyle = getComputedStyle(panelEl);
  const layoutLastRow = fr.all(".scan-row").at(-1);
  facts.layout = {
    order: [...panelEl.children].map((n) => n.className.split(" ")[0]),
    controls: [...fr.q(".scan-controls").children].map((n) => n.className.split(" ")[0]),
    rowsBeforeControls: Boolean(layoutLastRow.compareDocumentPosition(fr.q(".scan-controls")) & Node.DOCUMENT_POSITION_FOLLOWING),
    scopeAboveMode: boxOf(fr.q(".scan-scope")).bottom <= boxOf(fr.q(".scan-run-mode")).top + 0.5,
    modeAbovePrimary: boxOf(fr.q(".scan-run-mode")).bottom <= boxOf(fr.q(".scan-run")).top + 0.5,
    runWidth: boxOf(fr.q(".scan-run")).width,
    contentWidth: panelEl.clientWidth - parseFloat(panelStyle.paddingLeft) - parseFloat(panelStyle.paddingRight),
    modeClipped: fr.q(".scan-run-mode").scrollWidth > fr.q(".scan-run-mode").clientWidth,
    secondaryCss: fr.all(".scan-secondary").length,
  };
});

`;

export const GROUPS2B = `
await group(["reasons"], async () => {
  facts.reasons = {};
  const crapRed = await completedScan("crapRed");
  facts.reasons.crapRed = whyFacts(crapRed, "crap");
  click(crapRed.q('.scan-row[data-sensor="crap"] .scan-log-link'));
  await tick();
  facts.reasons.opened = crapRed.opened();
  const crapNoCov = await completedScan("crapNoCov");
  facts.reasons.crapNoCov = whyFacts(crapNoCov, "crap");
  facts.reasons.crapNoRun = whyFacts(await reasonScan("crapNoRun", "crap"), "crap");
  facts.reasons.mutationRed = whyFacts(await reasonScan("mutationRed", "mutation"), "mutation");
  facts.reasons.mutationNoCov = whyFacts(await reasonScan("mutationNoCov", "mutation"), "mutation");
  facts.reasons.plain = whyFacts(await reasonScan("plainFail", "crap"), "crap");
});

await group(["restart"], async () => {
  facts.restart = {};
  for (const name of ["refused", "okNewer", "copy", "none", "older", "tie"]) {
    const m = await draw(name);
    await m.openScan();
    facts.restart[name] = whyFacts(m, "crap");
  }
});

await group(["failed"], async () => {
  const t = await draw("failed", { until: "idle" });
  await t.openScan();
  await runnable(t);
  click(t.q(".scan-run"));
  await started(t);
  await t.go("ran");
  await tick(); await tick();
  facts.failed = t.panel();
});

await group(["sensorFail"], async () => {
  const t = await draw("failed", { until: "idle" });
  await t.openScan();
  await runnable(t);
  click(t.q(".scan-run"));
  await started(t);
  await t.go("ran");
  await tick(); await tick();
  click(t.q(".rail-files"));
  await tick();
  const failedFooter = { text: t.scanLineText(), buttons: t.footerButtons() };
  const messagesBefore = t.messages();
  const hiddenBefore = !t.visible(".scan-panel");
  t.act("Scan failed - tally", "Show");
  await tick();
  const dot = t.q(".rail-scan .rail-dot");
  t.act("Scan failed - tally", "Open log");
  await tick();
  facts.sensorFail = {
    footer: failedFooter,
    messages: messagesBefore,
    hiddenBefore,
    panelOpen: t.visible(".scan-panel"),
    dot: dot !== null && !dot.hidden && getComputedStyle(dot).display !== "none",
    opened: t.opened(),
    reasonLines: t.all(".scan-row").map((r) => r.querySelectorAll("div").length).reduce((a, b) => a + b, 0),
  };
});

await group(["moduleFail","missing"], async () => {
  const m = await draw("moduleFail", { until: "idle" });
  await m.openScan();
  await runnable(m);
  click(m.q(".scan-run"));
  await started(m);
  await m.go("ran");
  await tick(); await tick();
  click(m.q(".rail-files"));
  await tick();
  const moduleFooter = { text: m.scanLineText(), buttons: m.footerButtons() };
  const moduleMessages = m.messages();
  m.act("Describe wrote", "Show");
  await tick();
  facts.moduleFail = {
    footer: moduleFooter,
    messages: moduleMessages,
    header: m.q(".inspector")?.textContent ?? "",
    reason: m.q(".responsibility .finding.warning")?.textContent ?? "",
  };
  facts.missing = { text: m.q(".responsibility .muted, .responsibility .line")?.textContent ?? "", describe: m.all(".responsibility .describe").length };
  clock.offset = 0;
});

await group(["changedBefore","changed"], async () => {
  const changed = await draw("changed", { until: "before", ranNow: true });
  clock.offset = 2 * 3600000;
  await changed.openScan();
  facts.changedBefore = changed.panel();
  changed.drawn.release("edited");
  await changed.drawn.drained();
  await tick();
  facts.changed = changed.panel();
  clock.offset = 0;
});
`;

export const GROUPS3A = `
await group(["run"], async () => {
  const hold = gated("scan.start");
  const c = await draw("running", { until: "idle", hold: hold.hold });
  await c.openScan();
  await c.setTick("describe", true);
  await c.setTick("crap", true);
  hold.held = true;
  await runnable(c);
  click(c.q(".scan-run"));
  await heldReaches(hold);
  const heldSamples = c.rows().filter((r) => r.spinner > 0).length;
  const heldPlans = c.starts().length;
  hold.held = false;
  hold.release();
  await tick();
  await c.go("describing");
  await tick(); await tick(); await tick();
  const sample = () => ({ panel: c.panel(), footer: { text: c.scanLineText(), buttons: c.footerButtons() } });
  const first = sample();
  facts.run = { plans: c.starts(), heldSamples, heldPlans, first: first.panel, footer: first.footer };
  await c.go("afterDescribe");
  await tick(); await tick(); await tick();
  facts.run.afterDescribe = c.panel();
  await c.go("afterDuplication");
  await tick(); await tick(); await tick();
  facts.run.afterDuplication = c.panel();
  await c.go("done");
  await until(() => c.q(".scan-stop") === null, "the scan to finish");
  await tick(); await tick(); await tick();
  facts.run.after = c.panel();
  facts.run.footerAfter = { text: c.scanLineText(), buttons: c.footerButtons() };
  facts.run.written = c.writes().map((w) => w.ticked);
  facts.run.crapTickAfter = c.rows().find((r) => r.key === "crap").ticked;
  facts.run.messages = c.messages();
  const endedAt = current.events.map((e) => e.run && Date.parse(e.run.ended_at)).filter((n) => Number.isFinite(n));
  if (endedAt.length > 0) { clock.pin = null; clock.offset = Math.max(...endedAt) + 1000 - realNow(); }
  const crapAge = () => c.rows().find((r) => r.key === "crap").state;
  const target = c.rows().find((r) => !r.disabled);
  const box = c.q('.scan-row[data-sensor="' + target.key + '"] .scan-tick');
  box.focus();
  facts.run.focus = { before: { key: target.key, focused: document.activeElement === box } };
  facts.run.aged = { ticks: ageTicks.length, before: { header: c.panel().header, crap: crapAge() }, sentBefore: c.drawn.sent().filter((x) => x.args?.op !== "scan.estimate").length, startsBefore: c.starts().length };
  click(q(".bell"));
  await tick();
  const whenNodes = all(".message-list .msg .msg-when");
  const cardNodes = all(".message-list .msg");
  facts.run.tray = { before: { whens: whenNodes.map((n) => n.textContent) } };
  clock.offset += 3 * 60000;
  for (const run of ageTicks) run();
  await tick();
  facts.run.tray.after = { whens: all(".message-list .msg .msg-when").map((n) => n.textContent), sameCards: cardNodes.length > 0 && all(".message-list .msg").length === cardNodes.length && all(".message-list .msg").every((n, i) => n === cardNodes[i]), freshWhens: all(".message-list .msg .msg-when").length > 0 && all(".message-list .msg .msg-when").every((n) => !whenNodes.includes(n)) };
  const styleOf = (n) => { const s = getComputedStyle(n); return [s.color, s.fontSize, s.marginTop, s.lineHeight, s.display, s.textDecoration, s.outline].join("|"); };
  const updatedWhens = all(".message-list .msg .msg-when");
  const updatedMarkup = updatedWhens.map((n) => n.outerHTML);
  const updatedStyles = updatedWhens.map(styleOf);
  const updatedChildren = updatedWhens.map((n) => n.childNodes.length);
  click(q(".bell"));
  await tick();
  click(q(".bell"));
  await tick();
  const reopenedWhens = all(".message-list .msg .msg-when");
  facts.run.tray.compare = { updatedMarkup, freshMarkup: reopenedWhens.map((n) => n.outerHTML), updatedChildren, styleMatch: updatedStyles.length > 0 && updatedStyles.every((v, i) => v === styleOf(reopenedWhens[i])) };
  facts.run.aged.after = { header: c.panel().header, crap: crapAge() };
  facts.run.aged.sentAfter = c.drawn.sent().filter((x) => x.args?.op !== "scan.estimate").length;
  facts.run.aged.startsAfter = c.starts().length;
  facts.run.focus.after = { replaced: box.isConnected === false, key: document.activeElement?.closest("[data-sensor]")?.dataset.sensor ?? null, isCheckbox: document.activeElement?.classList.contains("scan-tick") === true, connected: document.activeElement?.isConnected === true };
  const clear = q(".message-clear");
  clear.focus();
  clock.offset += 60000;
  for (const run of ageTicks) run();
  await tick();
  facts.run.tray.focusKept = document.activeElement === clear && clear.isConnected;
  facts.run.tray.afterFocus = all(".message-list .msg .msg-when").map((n) => n.textContent);
  click(q(".bell"));
  await tick();
});

await group(["stopWhileRunning","modeWhileRunning","ticksWhileRunning","ticksAfterStop","stop"], async () => {
  const s = await draw("stopping", { until: "idle" });
  await s.openScan();
  await s.setTick("describe", true);
  await runnable(s);
  click(s.q(".scan-run"));
  await started(s);
  await s.go("describing");
  await tick(); await tick(); await tick();
  facts.stopWhileRunning = { count: s.all(".scan-buttons .scan-stop").length, buttons: s.panel().buttons, order: s.all(".scan-buttons button").map((b) => b.className.split(" ")[0]) };
  facts.modeWhileRunning = { disabled: s.all(".scan-run-mode button").map((b) => b.disabled), stopEnabled: s.q(".scan-stop").disabled === false };
  const tickedBefore = s.rows().map((r) => r.ticked);
  s.all(".scan-row-label").forEach((label) => click(label));
  await tick();
  facts.ticksWhileRunning = { disabled: s.rows().map((r) => r.disabled), unchanged: s.rows().map((r) => r.ticked).join() === tickedBefore.join(), stopEnabled: s.q(".scan-stop").disabled === false };
  click(s.q(".scan-stop"));
  await tick();
  await s.go("stopped");
  await tick(); await tick(); await tick();
  facts.ticksAfterStop = s.rows().map((r) => r.disabled);
  facts.stopMessages = s.messages();
  facts.stop = { footer: s.scanLineText(), footerButtons: s.footerButtons(), stopAfter: s.all(".scan-stop").length, button: s.q(".scan-run")?.textContent ?? "", disabled: s.q(".scan-run")?.disabled, stops: s.sentOf("core_call").filter((one) => one.args.op === "scan.stop").length };
});

`;

export const GROUPS3B = `
await group(["suiteStale"], async () => {
  const stale = await draw("suitesStale");
  await stale.openScan();
  click(stale.q('.scan-row[data-sensor="crap"] .scan-fold'));
  await tick();
  const styleOf = (row) => { const state = row.querySelector(".scan-state"); return { icon: state.querySelector("svg").innerHTML, className: state.className, text: row.querySelector(".scan-state-text").textContent, title: state.title }; };
  const suiteRow = (name) => stale.q('.scan-suite[data-sensor="crap"][data-suite="' + name + '"]');
  facts.suiteStale = { alert: drawIcon("circle-alert").innerHTML, behind: styleOf(suiteRow("app-suite")), current: styleOf(suiteRow("tools-suite")), behindKind: suiteRow("app-suite").dataset.state, currentKind: suiteRow("tools-suite").dataset.state };
});

await group(["suiteStart","suiteOpened","suiteFoldWritten","suiteAfterTick"], async () => {
  const sm = await draw("suites");
  await sm.openScan();
  const suiteTick = async (m, sensor, suite) => { const box = m.q('.scan-suite[data-sensor="' + sensor + '"][data-suite="' + suite + '"] .scan-tick'); box.checked = !box.checked; box.dispatchEvent(new Event("change", { bubbles: true })); await tick(); };
  facts.suiteStart = { crap: sensorRow(sm, "crap"), fold: foldOf(sm, "crap") };
  click(sm.q('.scan-row[data-sensor="crap"] .scan-fold'));
  await tick();
  facts.suiteOpened = foldOf(sm, "crap");
  facts.suiteFoldWritten = sm.writes().at(-1).folds;
  await suiteTick(sm, "crap", "unit");
  facts.suiteAfterTick = { sensor: sensorRow(sm, "crap"), written: sm.writes().at(-1) };
});

  await group(["suiteAddedAfterTick"], async () => {
  const added = await draw("suiteAdded", { until: "idle" });
  await added.openScan();
  await added.setTick("crap", true);
  const before = sensorRow(added, "crap");
  await added.go("suiteAdded");
  await tick(); await tick();
  click(added.q('.scan-row[data-sensor="crap"] .scan-fold'));
  await tick();
  facts.suiteAddedAfterTick = { before, sensor: sensorRow(added, "crap"), fold: foldOf(added, "crap") };
});

  await group(["suiteReopened","suiteArmed","suiteAfterScan","suiteWidths"], async () => {
  const reopened = await draw("suitesTicked", { until: "idle" });
  await reopened.openScan();
  facts.suiteReopened = { sensor: sensorRow(reopened, "crap"), fold: foldOf(reopened, "crap") };
  await reopened.setTick("crap", true);
  await reopened.setTick("crap", true);
  facts.suiteArmed = sensorRow(reopened, "crap");
  click(reopened.q(".scan-run-mode-full"));
  await tick();
  await runnable(reopened);
  click(reopened.q(".scan-run"));
  await startsReach(reopened, 1);
  await reopened.go("ran");
  await tick(); await tick(); await tick();
  facts.suiteAfterScan = { sensor: sensorRow(reopened, "crap"), fold: foldOf(reopened, "crap"), plan: reopened.starts().at(-1) };
  facts.suiteWidths = {};
  for (const width of [PANEL_LIMITS.tree.min, PANEL_LIMITS.tree.initial]) {
    const explorerEl = reopened.q(".explorer");
    explorerEl.style.setProperty("--tree-w", width + "px");
    await tick();
    for (const key of ["mutation"]) { if (reopened.all('.scan-suite[data-sensor="' + key + '"]').length === 0) { click(reopened.q('.scan-row[data-sensor="' + key + '"] .scan-fold')); await tick(); } }
    const panelEl = reopened.q(".scan-panel");
    const rowsNow = reopened.all(".scan-row");
    const reference = reopened.q('.scan-row[data-sensor="structure"]').getBoundingClientRect().height;
    facts.suiteWidths[width] = {
      count: rowsNow.length,
      heights: rowsNow.map((r) => Math.abs(r.getBoundingClientRect().height - reference) < 1),
      clipped: rowsNow.map((r) => r.scrollWidth > r.clientWidth + 0.5),
      nameClipped: rowsNow.map((r) => { const n = r.querySelector(".scan-row-name"); return n.scrollWidth > n.clientWidth; }),
      panelOverflow: panelEl.scrollWidth > panelEl.clientWidth + 0.5,
      panelWidth: panelEl.getBoundingClientRect().width,
    };
  }
});

await group(["foldAcrossRebuild","foldReopened","foldSecondScan"], async () => {
  const foldRun = await draw("suitesRan", { until: "idle" });
  await foldRun.openScan();
  if (foldOf(foldRun, "crap").open) { click(foldRun.q('.scan-row[data-sensor="crap"] .scan-fold')); await tick(); }
  click(foldRun.q('.scan-row[data-sensor="crap"] .scan-fold'));
  await tick();
  const foldBefore = { instance: foldRun.drawn.explorer(), chevron: foldRun.q('.scan-row[data-sensor="crap"] .scan-fold').getAttribute("aria-expanded"), suites: foldOf(foldRun, "crap").suites.length, folds: [...foldRun.writes().at(-1).folds] };
  click(foldRun.q(".scan-run-mode-full"));
  await tick();
  await runnable(foldRun);
  click(foldRun.q(".scan-run"));
  await started(foldRun);
  await foldRun.go("ran");
  await tick(); await tick(); await tick();
  facts.foldAcrossRebuild = { before: { chevron: foldBefore.chevron, suites: foldBefore.suites, folds: foldBefore.folds }, rebuilt: foldRun.drawn.explorer() !== foldBefore.instance, chevron: foldRun.q('.scan-row[data-sensor="crap"] .scan-fold').getAttribute("aria-expanded"), suites: foldOf(foldRun, "crap").suites.length, folds: [...foldRun.writes().at(-1).folds] };
  click(foldRun.q(".rail-files"));
  await tick();
  click(foldRun.q(".rail-scan"));
  await tick();
  facts.foldReopened = { chevron: foldRun.q('.scan-row[data-sensor="crap"] .scan-fold').getAttribute("aria-expanded"), folds: [...foldRun.writes().at(-1).folds] };
  click(foldRun.q('.scan-row[data-sensor="crap"] .scan-fold'));
  await tick();
  await idle(foldRun);
  click(foldRun.q(".scan-run"));
  await startsReach(foldRun, 2);
  facts.foldSecondScan = { chevron: foldRun.q('.scan-row[data-sensor="crap"] .scan-fold').getAttribute("aria-expanded") };
});

await group(["memoryAcrossFirstScan"], async () => {
  const memoryRun = await draw("suitesRan", { until: "idle" });
  const memoryRows = () => memoryRun.all('.tree .row[data-path^="app/"]').length;
  const memoryBefore = { instance: memoryRun.drawn.explorer(), rows: memoryRows() };
  click(memoryRun.q('.tree .row[data-path="app"] .name'));
  await tick();
  click(memoryRun.q('.tree .row[data-path="app/a.py"] .reye'));
  await tick();
  click(memoryRun.q('.box[data-id="app/a.py"] .box-body'));
  await tick();
  click(memoryRun.q('.selection-bar [aria-label^="Dependencies"]'));
  await tick();
  memoryBefore.opened = { rows: memoryRows(), inspector: memoryRun.q(".inspector-open") !== null };
  click(memoryRun.q(".rail-scan"));
  await tick();
  click(memoryRun.q(".scan-run-mode-full"));
  await tick();
  await runnable(memoryRun);
  click(memoryRun.q(".scan-run"));
  await startsReach(memoryRun, 1);
  await memoryRun.go("ran");
  await tick(); await tick(); await tick();
  facts.memoryAcrossFirstScan = { before: { rows: memoryBefore.rows, opened: memoryBefore.opened }, rebuilt: memoryRun.drawn.explorer() !== memoryBefore.instance, rows: memoryRows(), inspector: memoryRun.q(".inspector-open") !== null };
});

await group(["rapidTicks"], async () => {
  let releaseFirst = () => {};
  let firstHeld = 0;
  const firstReply = new Promise((resolve) => { releaseFirst = () => { firstHeld = 0; changed(); resolve(); }; });
  gates.push({ get waiting() { return firstHeld; } });
  let requests = 0;
  const rapid = await draw("suites", { hold: (command, args) => { if (command === "core_call" && args.op === "scan.ticks") { requests += 1; if (requests === 1) { firstHeld += 1; changed(); return firstReply; } return undefined; } return undefined; } });
  await rapid.openScan();
  click(rapid.q('.scan-row[data-sensor="crap"] .scan-fold'));
  await tick();
  const rapidBox = (suite) => rapid.q('.scan-suite[data-sensor="crap"][data-suite="' + suite + '"] .scan-tick');
  const rapidBefore = { unit: rapidBox("unit").checked, web: rapidBox("web").checked };
  const requestsBefore = rapid.sentOf("core_call").filter((one) => one.args.op === "scan.ticks").length;
  requests = 0;
  for (const suite of ["unit", "web"]) { const box = rapidBox(suite); box.checked = !box.checked; box.dispatchEvent(new Event("change", { bubbles: true })); }
  await tick();
  const requested = rapid.sentOf("core_call").filter((one) => one.args.op === "scan.ticks").slice(requestsBefore).map((one) => one.args.args);
  releaseFirst();
  await tick();
  facts.rapidTicks = { before: rapidBefore, requests: requested.map((r) => r.changes.map((c) => c.kind + ":" + c.suite)), after: { unit: rapidBox("unit").checked, web: rapidBox("web").checked } };
});
`;

export const GROUPS4 = `
await group(["estimateFailing"], async () => {
  const work = gated("sensor.work");
  const failing = await draw("timed", { until: "idle", hold: work.hold, fail: ["scan.estimate"] });
  await failing.openScan();
  work.held = true;
  await failing.setTick("mutation", true);
  await tick(); await tick();
  const estimates = () => failing.drawn.sent().filter((x) => x.args?.op === "scan.estimate").length;
  const before = estimates();
  for (let i = 0; i < 3; i++) { for (const run of ageTicks) run(); await tick(); }
  const after = estimates();
  const node = failing.q(".scan-estimate");
  const shown = node === null ? null : { exists: true, hidden: node.hidden, text: node.textContent };
  work.held = false;
  work.release();
  await tick(); await tick(); await tick();
  facts.estimateFailing = { before, after, shown, afterChange: estimates() };
});

await group(["estimatePending","estimateTicked","estimateUnticked"], async () => {
  const work = gated("sensor.work");
  const timed = await draw("timed", { until: "idle", hold: work.hold });
  await timed.openScan();
  const estimateOf = () => { const n = timed.q(".scan-estimate"); return n === null ? null : { exists: true, hidden: n.hidden, text: n.textContent, title: n.title, afterButtons: timed.q(".scan-buttons").compareDocumentPosition(n) === Node.DOCUMENT_POSITION_FOLLOWING }; };
  work.held = true;
  await timed.setTick("mutation", true);
  facts.estimatePending = estimateOf();
  work.held = false;
  work.release();
  await tick(); await tick(); await tick();
  facts.estimateTicked = estimateOf();
  await timed.setTick("mutation", false);
  facts.estimateUnticked = estimateOf();
});

await group(["beforePlan","beforePlanAfterRun","afterPlan"], async () => {
  const plan = gated("scan.plan");
  plan.held = true;
  const pending = await draw("plain", { hold: plan.hold });
  await pending.openScan();
  facts.beforePlan = pending.panel();
  await runnable(pending);
  click(pending.q(".scan-run"));
  await heldReaches(plan);
  facts.beforePlanAfterRun = pending.panel();
  plan.held = false;
  plan.release();
  await tick(); await tick();
  facts.afterPlan = pending.panel();
});

await group(["secondScanWaitsForRun"], async () => {
  const waits = await draw("suitesRan", { until: "idle" });
  await waits.openScan();
  click(waits.q(".scan-run-mode-full"));
  await tick();
  await runnable(waits);
  click(waits.q(".scan-run"));
  await started(waits);
  const duringRun = { run: waits.q(".scan-run") !== null, stop: waits.q(".scan-stop") !== null };
  await waits.go("ran");
  await idle(waits);
  facts.secondScanWaitsForRun = { duringRun, afterRun: { run: waits.q(".scan-run") !== null, stop: waits.q(".scan-stop") !== null } };
});
`;

export const GROUPS_ANALYSIS = `
await group(["unknownKinds"], async () => {
  const summaryOf = async (name, options) => {
    const m = await draw(name, options);
    await m.openScan();
    await tick(); await tick();
    return m.q(".summary-line")?.textContent ?? null;
  };
  facts.unknownKinds = {
    read: await summaryOf("typescriptOnly"),
    failed: await summaryOf("typescriptOnly", { fail: ["repository.watch"] }),
  };
});

await group(["partlyChecked"], async () => {
  const rowOf = async (name, options) => {
    const m = await draw(name, options);
    await m.openScan();
    await tick(); await tick();
    return { row: [...(m.q('.scan-row[data-sensor="structure"]')?.querySelectorAll("[title]") ?? [])].map((n) => n.title).join("|"), summary: m.q(".summary-line")?.textContent ?? null };
  };
  facts.partlyChecked = {
    published: await rowOf("partlyChecked"),
    unset: await rowOf("typescriptOnly"),
    failed: await rowOf("partlyChecked", { fail: ["repository.watch"] }),
  };
});

await group(["revisionAsks"], async () => {
  const m = await draw("edited", { until: "idle" });
  await m.openScan();
  await tick(); await tick();
  const asks = () => m.drawn.sent().filter((one) => one.command === "core_call" && one.args.op === "scan.plan").length;
  const first = asks();
  m.drawn.explorer().refreshPanel();
  await tick(); await tick();
  const unchanged = asks();
  await m.go("edited");
  await tick(); await tick();
  facts.revisionAsks = { first, unchanged, changed: asks() };
});
`;

export const FINISHED_ONLY_GROUP = `
await group(["finishedOnlyRun"], async () => {
  const only = await draw("finishedOnlyRun", { until: "idle" });
  await only.openScan();
  click(only.q(".scan-run-mode-full"));
  await tick();
  await runnable(only);
  click(only.q(".scan-run"));
  await started(only);
  await only.go("ran");
  await idle(only);
  facts.finishedOnlyRun = { run: only.q(".scan-run") !== null, stop: only.q(".scan-stop") !== null };
});
`;

export const GROUPS_FAILURES = `
await group(["commandMissing","commandExited"], async () => {
  const replies = {
    commandMissing: { kind: "missing", hint: "recognizer-scan-typescript is not installed" },
    commandExited: { kind: "exited", status: "exit 2", stderr: "scanner broke" },
  };
  for (const [key, unavailable] of Object.entries(replies)) {
    let armed = false;
    const t = await draw("commandFail", {
      until: "idle",
      answer: (command, args) => armed && command === "core_call" && args.op === "scan.start" ? { unavailable } : undefined,
    });
    await t.openScan();
    click(t.q(".scan-run-mode-full"));
    await tick();
    await runnable(t);
    armed = true;
    click(t.q(".scan-run"));
    await started(t);
    await tick();
    facts[key] = t.messages();
  }
});

await group(["scannerFailure"], async () => {
  let starts = 0;
  const t = await draw("scannerFail", {
    until: "idle",
    fake: true,
    answer: (command, args) => {
      if (command !== "core_call" || args.op !== "scan.start") return undefined;
      starts += 1;
      return starts > 1 ? recordings.scannerFail.commands.filter((c) => c.args.op === "scan.start").at(-1).reply : undefined;
    },
  });
  await t.openScan();
  const runStarts = recordings.scannerFail.events
    .filter((e) => e.run && e.run.phase === "running")
    .map((e) => Date.parse(e.run.started_at));
  clock.offset = Math.max(...runStarts) - 1000 - realNow();
  click(t.q(".scan-run-mode-full"));
  await tick();
  await runnable(t);
  click(t.q(".scan-run"));
  await started(t);
  await t.go("ran");
  for (let i = 0; i < 100 && t.q(".scan-stop") !== null; i += 1) await tick();
  await tick();
  facts.scannerFailure = t.messages();
  clock.offset = 0;
});
`;

export const chunksWith = (names: string[]): string[] => {
  const chunks = [
    GROUPS,
    GROUPS2A,
    GROUPS2B,
    GROUPS3A,
    GROUPS3B,
    GROUPS4,
    FINISHED_ONLY_GROUP,
  ].flatMap(eachGroup);

  return [
    ...new Set(
      names.map((name) => {
        const chunk = chunks.find((one) => one.includes(`facts.${name} =`));

        if (chunk === undefined) {
          throw new Error(`no group sets fact ${name}`);
        }

        return chunk;
      }),
    ),
  ];
};

const SECOND_RUN = new Set(["suitesRan", "scope"]);

type RunEvent = { run?: { run_id: string; started_at: string } };

const withSecondRun = <
  T extends {
    events: unknown[];
    marks?: Record<string, number>;
    holdRunRecords?: boolean;
  },
>(
  recording: T,
): T => {
  const events = recording.events as RunEvent[];
  const last = [...events]
    .reverse()
    .find((e) => e.run !== undefined && e.run !== null);

  if (last?.run === undefined) {
    return recording;
  }

  const second = {
    ...last,
    run: {
      ...last.run,
      run_id: `${last.run.run_id}-second`,
      started_at: new Date(
        Date.parse(last.run.started_at) + 1000,
      ).toISOString(),
    },
  };

  return {
    ...recording,
    holdRunRecords: true,
    events: [...events, second],
    marks: Object.fromEntries(
      Object.entries(recording.marks ?? {}).map(([name, mark]) => [
        name,
        mark === events.length ? events.length + 1 : mark,
      ]),
    ),
  };
};

export const scanPanelFacts = async (
  sets: string[],
): Promise<{ facts: Facts }> => {
  const body = sets.join("\n");
  const picked = Object.fromEntries(
    Object.entries(SCENARIOS()).filter(
      ([name]) =>
        body.includes(`"${name}"`) ||
        (name === "suitesRan" && body.includes('"finishedOnlyRun"')),
    ),
  );
  const named = await lookRoots(picked);
  const recordings: Record<string, unknown> = Object.fromEntries(
    Object.entries(named).map(([name, { produced: _, ...one }]) => [
      name,
      SECOND_RUN.has(name) ? withSecondRun(one) : one,
    ]),
  );

  if (body.includes('"finishedOnlyRun"')) {
    const { produced: _, ...ran } = named.suitesRan;
    const all = ran.events as { run?: { phase?: string } }[];
    const dropped = (mark: number) =>
      all.slice(0, mark).filter((e) => e.run?.phase === "running").length;

    recordings.finishedOnlyRun = withSecondRun({
      ...ran,
      events: all.filter((e) => e.run?.phase !== "running"),
      marks: Object.fromEntries(
        Object.entries((ran.marks ?? {}) as Record<string, number>).map(
          ([name, mark]) => [name, mark - dropped(mark)],
        ),
      ),
    });
  }
  const collected: Collected = { facts: {}, errors: {} };

  for (const part of sets) {
    const page = await collectFacts<Collected>(
      PAGE(recordings, part),
      "scan-panel-look",
    );

    Object.assign(collected.facts, page.facts);
    Object.assign(collected.errors, page.errors);
  }

  return {
    facts: new Proxy(collected.facts, {
      get: (target, key) => {
        if (key in target) {
          return target[key];
        }

        throw new Error(
          collected.errors[String(key)] ?? `no fact ${String(key)}`,
        );
      },
    }),
  };
};
