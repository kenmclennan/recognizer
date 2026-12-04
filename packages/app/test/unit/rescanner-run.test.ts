import { ScanRun } from "@recognizer/core";
import { describe, expect, it, vi } from "vitest";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import {
  committedScan,
  event,
  failingScanner,
  Gate,
  type Program,
  sensorProgram,
  typescriptScanner,
} from "../../../cli/test/support/index";
import { OPEN_RUN, type PlannedRun } from "../../src/scan-freshness";
import type { ScanTicks } from "../../src/scan-panel-model";
import { disposeRoots, untilHolds } from "../app-harness";
import { inProcessAppRoot } from "../in-process-root";
import {
  afterOpen,
  describerFailing,
  describerProgram,
  type SensorsScript,
  type SuiteScript,
  sampleFiles,
  sensorsOf,
  settledRun,
  untilTogether,
} from "../rescan-support";

const FRESH = {
  describe: false,
  sensors: true,
  ticked: null,
  remembered: false,
};

const SUITE_TICKS = {
  mut: { ticked: ["unit", "web"], known: ["unit", "web"] },
};

const BOTH_SUITES: SuiteScript = [
  { name: "unit", language: "python" },
  { name: "web", language: "typescript" },
];

const TESTING_SENSORS: SensorsScript = {
  mut: { runsTests: true, suites: BOTH_SUITES },
  alpha: {},
};

const stalePlan = async (
  root: Root,
  host: { ticks(): ScanTicks },
  sense: string[],
): Promise<PlannedRun> => {
  const view = await root.service.call("scan.plan", {
    repository: root.repository,
    mode: "rescan",
    ticks: {
      ...host.ticks(),
      ticked: sense,
      armed: ["mut"],
      suites: SUITE_TICKS,
    },
    scope: null,
    changed: [],
  });

  return {
    plan: (view as unknown as { ok: { intent: PlannedRun["plan"] } }).ok.intent,
    dropped: [],
    modules: 0,
    idle: false,
    label: "Run",
    progress: "Running",
    work: {},
  };
};

const lifecycle = /^Scan (started|complete|failed|refused)/;

const phaseOf = (line: { run?: unknown }) =>
  (line.run as { phase: string } | undefined)?.phase;

const activeRecord = (line: { run?: unknown }) =>
  phaseOf(line) === "checking" || phaseOf(line) === "running";

const endedRecord = (line: { run?: unknown }) => !activeRecord(line);

const failingWith =
  (program: Program, stderr: string): Program =>
  (call) =>
    call.args[0] === "run"
      ? Promise.resolve(program(call)).then((result) => ({
          ...result,
          status: 1,
          stdout: "",
          stderr,
        }))
      : program(call);

type Root = Awaited<ReturnType<typeof inProcessAppRoot>>;

type Mode = { scanner: "ok" | "bad-flag" | "missing"; stderr?: string };

const scannerIn = (mode: Mode): Program => {
  const real = typescriptScanner();

  return (call) => {
    if (call.args[0] === "run" && mode.scanner === "bad-flag") {
      return {
        started: true,
        status: 2,
        stdout: "",
        stderr: mode.stderr ?? "bad flag\n",
      };
    }

    if (mode.scanner === "missing") {
      return { started: false, status: 127, stdout: "", stderr: "" };
    }

    return real(call);
  };
};

type Begin = Parameters<typeof inProcessAppRoot>[0] & {
  describer?: Program;
  mode?: Mode;
  override?: Record<string, Program>;
  withholdOpenRecords?: boolean;
};

async function begin(scripts: SensorsScript, options: Begin = {}) {
  const { config, programs } = sensorsOf(scripts);
  const {
    describer,
    mode = { scanner: "ok" },
    override = {},
    withholdOpenRecords = false,
    ...rest
  } = options;
  const root = await inProcessAppRoot({
    config,
    programs: {
      ...programs,
      "recognizer-scan-typescript": scannerIn(mode),
      ...(describer === undefined
        ? {}
        : { "recognizer-describe-fake": describer }),
      ...override,
    },
    describing: { batchSize: 3, confirmAboveUsd: 0 },
    files: sampleFiles(),
    ticks: FRESH,
    ...(withholdOpenRecords ? { held: ["run" as const] } : {}),
    ...rest,
  });
  const opened = await afterOpen(root);

  if (withholdOpenRecords) {
    root.delivery.discard("run");
  }
  const host = root.view.explorer()?.host;

  if (host === undefined) {
    throw new Error("no explorer after open");
  }

  return { root, opened, host };
}

const plannedFor = async (
  root: Root,
  sense: string[],
  label: string,
  progress: string,
  names: boolean,
  structure = false,
): Promise<PlannedRun> => {
  const view = await root.service.call("scan.plan", {
    repository: root.repository,
    mode: "rescan",
    ticks: {
      describe: false,
      ticked: structure ? ["structure", ...sense] : sense,
      armed: [],
      onlyView: false,
      suites: {},
      folds: [],
    },
    scope: null,
    changed: [],
  });

  return {
    plan: (view as unknown as { ok: { intent: PlannedRun["plan"] } }).ok.intent,
    dropped: [],
    modules: 0,
    idle: false,
    label,
    progress,
    names,
    work: {},
  };
};

const changeSource = (root: Root) => {
  root.io.files.writeFile(
    `${root.repository}/api/src/extra.ts`,
    "export const extra = 1;\n",
  );
  root.repositories.commitAll(root.repository, "more");
};

async function planned(
  script: SensorsScript[string],
  progress: string,
  until: (text: string | null) => boolean,
): Promise<(string | null)[]> {
  const gate = gated();
  const { root, opened, host } = await begin({
    alpha: { ...script, gate },
  });
  const plan = await plannedFor(root, ["alpha"], "Run alpha", progress, true);

  host.run(null, plan);
  await reaches(root, () =>
    host.runState().started === "alpha" ? true : undefined,
  );
  await reaches(root, () =>
    root.view.progress.some(until) ? true : undefined,
  );
  await root.service.signal(500);

  const shown = root.view.progress.filter((text) => text?.includes("Alpha"));

  gate.open();
  await settledRun(root, opened);

  return shown;
}

const posts = (root: Root) =>
  root.view.tray.posted.filter((one) => !lifecycle.test(one.input.text));

const startExternal = (root: Root, args: Record<string, unknown> = {}) => {
  const other = root.second();

  other.send("scan.start", {
    repository: root.repository,
    ...args,
  });

  return other;
};

const postedText = (root: Root, pattern: RegExp) => () =>
  root.view.tray.posted.find((one) => pattern.test(one.input.text))?.input;

const gated = () => {
  const gate = new Gate();

  gate.hold();

  return gate;
};

const walk = async (
  root: Root,
  host: { runState(): { started: string | null } },
  gates: [string, Gate][],
) => {
  for (const [name, gate] of gates) {
    await untilHolds(root.service, () =>
      host.runState().started === name ? true : undefined,
    );
    gate.open();
  }
};

const reaches = <T>(root: Root, find: () => T | undefined) =>
  untilHolds(root.service, find);

const setBaseline = (root: Root, ids: string[]) =>
  root.io.files.writeFile(
    `${root.repository}/.recognizer/baselines/violations.json`,
    JSON.stringify({
      schema_version: ids[0],
      violations: [],
    }),
  );

const entry = (id: string) => `baseline schema_version ${id} is not supported`;

const baselines = (root: Root) =>
  root.view.explorers.flatMap((one) =>
    one.loads.map((load) =>
      load.baselineProblem == null ? null : [load.baselineProblem],
    ),
  );

const loadsReach = (root: Root, count: number) => () =>
  baselines(root).length >= count ? true : undefined;

describe("createRescanner", () => {
  it("posts exactly Scan started and Scan complete, and no error, when a scan ends within one tick", async () => {
    const { root, opened, host } = await begin(
      { alpha: {} },
      { alignedWallClock: true, withholdOpenRecords: true },
    );

    host.run(null);
    await settledRun(root, opened);
    await reaches(root, postedText(root, /^Scan complete/));
    await root.service.signal(500);

    expect(root.view.tray.posted.map((one) => one.input)).toEqual([
      { kind: "info", text: "Scan started - Alpha, Structural analysis" },
      { kind: "done", text: expect.stringMatching(/^Scan complete/) },
    ]);
  });

  for (const held of [false, true]) {
    it(`posts one Scan failed and no adoption error when a failing scan ends within one tick${held ? " while the finished scan is being adopted" : ""}`, async () => {
      const adopting = new Gate();
      const { programs } = sensorsOf({ alpha: {} });
      const { root, opened, host } = await begin(
        { alpha: {} },
        {
          alignedWallClock: true,
          ...(held ? { holds: { adopt_scan: adopting } } : {}),
          override: {
            "recognizer-sense-alpha": failingWith(
              programs["recognizer-sense-alpha"] as Program,
              "no coverage",
            ),
          },
        },
      );

      if (held) {
        adopting.hold();
      }

      host.run(null);

      if (held) {
        await reaches(root, () =>
          Object.keys(host.runState().failures).length === 1 ? true : undefined,
        );
        adopting.open();
      }

      await settledRun(root, opened);
      await reaches(root, postedText(root, /^Scan failed/));
      await root.service.signal(500);

      const texts = root.view.tray.posted.map((one) => one.input.text);

      expect(texts.filter((one) => /^Scan failed/.test(one))).toEqual([
        "Scan failed - alpha: no coverage",
      ]);
      expect(
        texts.filter((one) => /no scan is waiting|exited non-zero/.test(one)),
      ).toEqual([]);
    });
  }

  for (const holding of [null, "run", "outcome"] as const) {
    it(`posts no adoption error when a clean command-line scan ends with the app open${holding === null ? "" : `, the ${holding} delivery held back`}`, async () => {
      const gate = gated();
      const { root, host } = await begin({ alpha: { gate } });

      const other = startExternal(root, { describe: false, sense: ["alpha"] });

      await untilTogether(root, other, () =>
        host.runState().started === "alpha" ? true : undefined,
      );

      const held = holding === null ? null : root.delivery.hold(holding);

      gate.open();
      await other.advance(1500);
      await root.service.signal(500);
      held?.release();
      await untilTogether(root, other, postedText(root, /^Scan complete/));
      await other.advance(2000);
      await root.service.signal(2000);

      const texts = root.view.tray.posted.map((one) => one.input.text);

      expect(texts.filter((one) => /^Scan complete/.test(one))).toHaveLength(1);
      expect(
        texts.filter((one) => /no scan is waiting|exited non-zero/.test(one)),
      ).toEqual([]);
    });
  }

  it("posts one Scan complete when the end of a command-line scan is delivered twice", async () => {
    const gate = gated();
    const { root } = await begin(
      { alpha: { gate } },
      { alignedWallClock: true },
    );
    const held = root.delivery.hold("run");

    const other = startExternal(root, { describe: false, sense: ["alpha"] });

    await other.advance(1500);
    gate.open();
    await other.advance(3000);
    await root.service.signal(3000);
    held.release(
      (line) =>
        (line as { run?: { phase?: string } }).run?.phase === "finished",
      2,
    );
    await untilTogether(root, other, postedText(root, /^Scan complete/));
    await other.advance(2000);
    await root.service.signal(2000);

    const texts = root.view.tray.posted.map((one) => one.input.text);

    expect(texts.filter((one) => /^Scan complete/.test(one))).toHaveLength(1);
  });

  it("posts a sensor's failure before Scan failed on the first app-started scan after open, in every round", async () => {
    const orders: string[][] = [];

    for (let round = 0; round < 8; round += 1) {
      const { programs } = sensorsOf({ alpha: {} });
      const { root, opened, host } = await begin(
        { alpha: {} },
        {
          alignedWallClock: true,
          override: {
            "recognizer-sense-alpha": failingWith(
              programs["recognizer-sense-alpha"] as Program,
              "no coverage",
            ),
          },
        },
      );

      host.run(null);
      await settledRun(root, opened);
      await reaches(root, postedText(root, /^Scan failed/));
      await root.service.signal(500);

      orders.push(
        root.view.tray.posted
          .map((one) => one.input.text)
          .filter((one) => /failed/.test(one)),
      );
      expect(root.waits.requested()).toEqual([]);
      disposeRoots();
    }

    for (const order of orders) {
      expect(order).toEqual([
        "alpha failed: no coverage",
        "Scan failed - alpha: no coverage",
      ]);
    }
  });

  describe("an app-started scan whose run view arrives after the scan outcome", () => {
    const failedTexts = (root: Root) =>
      root.view.tray.posted
        .map((one) => one.input.text)
        .filter((one) => /failed/.test(one));

    const endTexts = (root: Root) =>
      root.view.tray.posted
        .map((one) => one.input.text)
        .filter((one) => /^Scan failed/.test(one));

    async function heldScan(scripts: SensorsScript) {
      const { programs } = sensorsOf(scripts);
      const { root, opened, host } = await begin(scripts, {
        alignedWallClock: true,
        override: {
          "recognizer-sense-alpha": failingWith(
            programs["recognizer-sense-alpha"] as Program,
            "no coverage",
          ),
        },
      });

      const held = root.delivery.hold("state");
      const finished = host.run(null);

      await untilHolds(root.service, () =>
        root.service.started.length > opened ? true : undefined,
      );
      await untilHolds(root.service, () =>
        root.waits.pending() === 1 || endTexts(root).length > 0
          ? true
          : undefined,
      );

      return { root, finished, held };
    }

    it("posts the sensor's failure before Scan failed, ordered by the run view", async () => {
      const { root, finished, held } = await heldScan({ alpha: {} });

      expect(endTexts(root)).toEqual([]);

      held.release();
      await finished;
      await untilHolds(root.service, () =>
        endTexts(root).length > 0 ? true : undefined,
      );

      expect(failedTexts(root)).toEqual([
        "alpha failed: no coverage",
        "Scan failed - alpha: no coverage",
      ]);
      expect(root.waits.requested()).toEqual([ScanRun.IDLE_POLL_MS]);
    });

    it("posts the end message once and the sensor line after it when the run view never arrives", async () => {
      const { root, finished, held } = await heldScan({ alpha: {} });

      root.waits.expire();
      await finished;
      await untilHolds(root.service, () =>
        endTexts(root).length > 0 ? true : undefined,
      );

      expect(root.waits.requested()).toEqual([ScanRun.IDLE_POLL_MS]);
      expect(endTexts(root)).toEqual(["Scan failed - alpha: no coverage"]);

      held.release();
      await untilHolds(root.service, () =>
        failedTexts(root).length === 2 ? true : undefined,
      );

      expect(failedTexts(root)).toEqual([
        "Scan failed - alpha: no coverage",
        "alpha failed: no coverage",
      ]);
    });

    it("posts one failure line for the failing sensor and none for the passing one", async () => {
      const { root, finished, held } = await heldScan({ alpha: {}, beta: {} });

      held.release();
      await finished;
      await untilHolds(root.service, () =>
        endTexts(root).length > 0 ? true : undefined,
      );

      expect(failedTexts(root)).toEqual([
        "alpha failed: no coverage",
        "Scan failed - alpha: no coverage",
      ]);
    });
  });

  it("shows the planned sensors as running before the marker is written", async () => {
    const gate = new Gate();
    const { root, host } = await begin(
      { alpha: {}, beta: {} },
      {
        alignedWallClock: true,
        override: { "recognizer-scan-typescript": typescriptScanner({ gate }) },
      },
    );

    const plan = await plannedFor(
      root,
      ["alpha", "beta"],
      "Run all",
      "All",
      true,
      true,
    );

    changeSource(root);
    gate.hold();
    host.run(null, plan);

    await reaches(root, () =>
      host.runState().running.length > 0 ? true : undefined,
    );

    const during = host.runState();

    expect(during.running).toEqual(["structure", "alpha", "beta"]);
    expect(during.started).toBeNull();

    gate.open();
    await reaches(root, postedText(root, /^Scan complete/));

    await reaches(root, () =>
      host.runState().running.length === 0 ? true : undefined,
    );

    expect(host.runState().running).toEqual([]);
  });

  it("keeps every sensor's last entry and posts the end message when the run ends within one tick", async () => {
    const { root, opened, host } = await begin(
      {
        alpha: {},
        beta: { fails: true },
      },
      { alignedWallClock: true },
    );

    host.run(null);
    await settledRun(root, opened);
    await reaches(root, () =>
      Object.keys(host.runState().ranAt).length === 3 ? true : undefined,
    );
    await reaches(root, postedText(root, /^Scan (complete|failed)/));

    expect(Object.keys(host.runState().ranAt)).toEqual([
      "alpha",
      "beta",
      "structure",
    ]);
    expect(Object.keys(host.runState().failures)).toEqual(["beta"]);
    expect(host.runState().running).toEqual([]);
  });

  it("posts the end message and keeps the failure when the run record lands while the app is still adopting the finished scan", async () => {
    const adopting = new Gate();
    const { root, host } = await begin(
      { alpha: {}, beta: { fails: true } },
      { alignedWallClock: true, holds: { adopt_scan: adopting } },
    );

    adopting.hold();
    host.run(null);

    await reaches(root, () =>
      Object.keys(host.runState().failures).length === 1 ? true : undefined,
    );
    adopting.open();
    await reaches(root, postedText(root, /^Scan (complete|failed)/));

    expect(Object.keys(host.runState().ranAt)).toEqual([
      "alpha",
      "beta",
      "structure",
    ]);
    expect(host.runState().running).toEqual([]);
  });

  it("shows only the started sensor as running, the rest waiting, and holds a failure until the sensor next finishes ok", async () => {
    const alpha = gated();
    const beta = gated();
    const { root, opened, host } = await begin({
      alpha: { gate: alpha, fails: true },
      beta: { gate: beta },
    });
    const seen: (string | null)[] = [];

    host.run(null);
    await reaches(root, () =>
      host.runState().started === "alpha" ? true : undefined,
    );
    seen.push(host.runState().started);
    alpha.open();
    await reaches(root, () =>
      host.runState().started === "beta" ? true : undefined,
    );
    seen.push(host.runState().started);
    beta.open();
    await settledRun(root, opened);

    expect(seen).toEqual(["alpha", "beta"]);
    expect(Object.keys(host.runState().failures)).toEqual(["alpha"]);
    expect(host.runState().running).toEqual([]);
    expect(host.runState().started).toBeNull();

    const second = await begin({ alpha: {}, beta: {} });

    second.host.run(null);
    await settledRun(second.root, second.opened);

    expect(second.host.runState().failures).toEqual({});
  });

  it.each([
    { ending: "ended" },
    { ending: "failed" },
    { ending: "cancelled" },
    { ending: "skipped" },
  ])("the structure row leaves running on $ending", async ({ ending }) => {
    const gate = new Gate();
    const { root, host } = await begin(
      { alpha: {} },
      {
        alignedWallClock: true,
        ...(ending === "failed"
          ? { mode: { scanner: "bad-flag" as const } }
          : {}),
        ...(ending === "cancelled"
          ? {
              override: {
                "recognizer-scan-typescript": typescriptScanner({ gate }),
              },
            }
          : {}),
      },
    );
    const plan = await plannedFor(
      root,
      ["alpha"],
      "Run",
      "Run",
      true,
      ending !== "skipped",
    );

    changeSource(root);

    if (ending === "cancelled") {
      gate.hold();
    }

    host.run(null, plan);

    if (ending === "cancelled") {
      await reaches(root, () =>
        host.runState().running.includes("structure") ? true : undefined,
      );
      host.stop();
      gate.open();
    }

    await reaches(root, () =>
      host.runState().running.length === 0 && !host.running()
        ? true
        : undefined,
    );

    expect(host.runState().running).not.toContain("structure");
    expect(host.runState().started).toBeNull();
  });

  it("keeps a failure across a run that does not include the plugin", async () => {
    const { root, opened, host } = await begin(
      { alpha: { fails: true }, beta: {} },
      { alignedWallClock: true },
    );

    host.run(null);
    await settledRun(root, opened);
    await reaches(root, () =>
      Object.keys(host.runState().failures).length === 1 ? true : undefined,
    );

    expect(Object.keys(host.runState().failures)).toEqual(["alpha"]);

    const failedAt = host.runState().ranAt.alpha;
    const plan = await plannedFor(root, ["beta"], "Run beta", "Beta", true);

    host.run(null, plan);
    await reaches(root, () =>
      host.runState().running.length === 0 &&
      host.runState().ranAt.beta !== undefined
        ? true
        : undefined,
    );

    expect(Object.keys(host.runState().failures)).toEqual(["alpha"]);
    expect(host.runState().ranAt.alpha).toBe(failedAt);
  });

  it("shows no failure once the plugin later finishes ok", async () => {
    const failing = sensorsOf({ alpha: { fails: true } }).programs;
    const passing = sensorsOf({ alpha: {} }).programs;
    let failNext = true;
    const { root, opened, host } = await begin(
      { alpha: {} },
      {
        alignedWallClock: true,
        override: {
          "recognizer-sense-alpha": (call) =>
            (failNext ? failing : passing)["recognizer-sense-alpha"](call),
        },
      },
    );

    host.run(null);
    await settledRun(root, opened);
    await reaches(root, () =>
      Object.keys(host.runState().failures).length === 1 ? true : undefined,
    );

    const failedAt = host.runState().ranAt.alpha;

    failNext = false;
    host.run(null);
    await reaches(root, () =>
      Object.keys(host.runState().failures).length === 0 &&
      host.runState().running.length === 0 &&
      host.runState().ranAt.alpha !== failedAt
        ? true
        : undefined,
    );

    expect(host.runState().failures).toEqual({});
    expect(host.runState().ranAt.alpha).toBeGreaterThan(failedAt);
  });

  it("re-reads findings and updates the running state as each sensor reports", async () => {
    const alpha = gated();
    const beta = gated();
    const { root, opened, host } = await begin(
      {
        alpha: { gate: alpha },
        beta: { gate: beta, fails: true },
      },
      { alignedWallClock: true },
    );

    host.run(null);
    await reaches(root, () =>
      host.runState().started === "alpha" ? true : undefined,
    );

    expect(host.runState().running).toEqual(["alpha", "beta", "structure"]);

    alpha.open();
    await reaches(root, () =>
      host.runState().started === "beta" ? true : undefined,
    );

    expect(host.runState().running).toEqual(["beta", "structure"]);
    expect(Object.keys(host.runState().ranAt)).toEqual(["alpha"]);
    await reaches(root, () =>
      root.view
        .loaded()
        ?.sensors.some((one) => one.name === "alpha" && one.status === "ran")
        ? true
        : undefined,
    );

    expect(root.view.loaded()?.sensors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "alpha", status: "ran" }),
      ]),
    );

    beta.open();
    await settledRun(root, opened);
    await reaches(root, postedText(root, /^Scan (complete|failed)/));
    await reaches(root, () =>
      host.runState().running.length === 0 ? true : undefined,
    );
    await reaches(root, () =>
      root.view.tray.posted.some(
        (one) => one.input.text === "beta failed: command exited with status 1",
      )
        ? true
        : undefined,
    );

    expect(Object.keys(host.runState().failures)).toEqual(["beta"]);
    expect(Object.keys(host.runState().ranAt)).toEqual([
      "alpha",
      "beta",
      "structure",
    ]);
    expect(host.runState().running).toEqual([]);
    expect(
      root.view.tray.posted.filter(
        (one) => one.input.text === "beta failed: command exited with status 1",
      ),
    ).toHaveLength(1);
  });

  it("renders the canvas when extraction settles, before describe and sense run", async () => {
    const hold = gated();
    const { config, programs } = sensorsOf({ alpha: {} });
    const root = await inProcessAppRoot({
      config,
      programs: {
        ...programs,
        "recognizer-describe-fake": describerProgram(hold),
      },
      describing: { batchSize: 3, confirmAboveUsd: 0 },
      files: sampleFiles(),
      ticks: { ...FRESH, describe: true },
      alignedWallClock: true,
      folderKnown: false,
    });
    const other = root.second();

    other.send("scan.start", {
      repository: root.repository,
      describe: "stale",
      sense: ["alpha"],
    });
    root.assignFolder();

    expect(root.view.explorers).toHaveLength(0);

    await untilTogether(root, other, () =>
      root.view.explorers.length === 1 ? true : undefined,
    );

    const host = root.view.explorer()?.host;

    expect(Object.keys(host?.runState().ranAt ?? {})).toEqual([]);
    expect(
      root.view.tray.posted.filter((one) =>
        /^Scan complete/.test(one.input.text),
      ),
    ).toEqual([]);

    hold.open();
    await untilTogether(root, other, () =>
      root.view.tray.posted.some((one) =>
        /^Describe wrote 15 lines, 0 files failed\./.test(one.input.text),
      )
        ? true
        : undefined,
    );

    expect(
      root.view.tray.posted.filter((one) =>
        /^Describe wrote 15 lines, 0 files failed\./.test(one.input.text),
      ),
    ).toHaveLength(1);
  });

  it("attaches Open log to the end message and the sensor failure when the scan fails as a whole", async () => {
    const { root, opened, host } = await begin(
      { alpha: {}, beta: { fails: true } },
      {
        alignedWallClock: true,
        withholdOpenRecords: true,
        override: {
          "recognizer-scan-typescript": failingWith(
            typescriptScanner(),
            "boom\n",
          ),
        },
      },
    );

    host.run(null);
    await settledRun(root, opened);
    await reaches(root, postedText(root, /^Scan failed/));

    const extract = root.view.tray.posted.find((one) =>
      /^typescript failed/.test(one.input.text),
    );
    const sensor = root.view.tray.posted.find((one) =>
      /^beta failed/.test(one.input.text),
    );
    const ended = root.view.tray.posted.find((one) =>
      /^Scan failed/.test(one.input.text),
    );
    const attached = root.view.tray.attached.filter(
      (one) => one.extra.label === "Open log",
    );

    expect(root.view.tray.removed).toEqual([extract?.id]);
    expect(ended?.input.text).toBe(
      "Scan failed - scan: scanner-failed - exit 1: boom",
    );
    expect(sensor?.input.action?.label).toBe("Show");
    expect(attached.map((one) => one.id).sort()).toEqual(
      [ended?.id, sensor?.id].sort(),
    );
  });

  it("merges a failed sensor's message into Scan failed with Show and Open log", async () => {
    const { programs } = sensorsOf({ alpha: {} });
    const { root, opened, host } = await begin(
      { alpha: {} },
      {
        alignedWallClock: true,
        withholdOpenRecords: true,
        override: {
          "recognizer-sense-alpha": failingWith(
            programs["recognizer-sense-alpha"] as Program,
            "no coverage",
          ),
        },
      },
    );

    host.run(null);
    await settledRun(root, opened);
    await reaches(root, postedText(root, /^Scan failed/));

    const midRun = root.view.tray.posted.find((one) =>
      /^alpha failed/.test(one.input.text),
    );
    const ended = root.view.tray.posted.find((one) =>
      /^Scan failed/.test(one.input.text),
    );
    const attached = root.view.tray.attached.filter(
      (one) => one.extra.label === "Open log",
    );

    expect(midRun).toBeDefined();
    expect(root.view.tray.posted.indexOf(midRun as never)).toBeLessThan(
      root.view.tray.posted.indexOf(ended as never),
    );
    expect(ended?.input.text).toBe("Scan failed - alpha: no coverage");
    expect(root.view.tray.removed).toEqual([midRun?.id]);
    expect(ended?.input.action?.label).toBe("Show");
    expect(attached.map((one) => one.id)).toContain(ended?.id);
    expect(attached.map((one) => one.id)).not.toContain(midRun?.id);

    ended?.input.action?.run();

    expect(root.view.explorer()?.shown.map((one) => one.kind)).toContain(
      "sensor",
    );
  });

  it("withdraws only the sensor message the failed run names when two sensors fail", async () => {
    const { root, opened, host } = await begin(
      { alpha: { fails: true }, beta: { fails: true } },
      { alignedWallClock: true, withholdOpenRecords: true },
    );

    host.run(null);
    await settledRun(root, opened);
    await reaches(root, postedText(root, /^Scan failed/));

    const ended = root.view.tray.posted.find((one) =>
      /^Scan failed/.test(one.input.text),
    );
    const named = /^Scan failed - (\w+):/.exec(ended?.input.text ?? "")?.[1];
    const other = named === "alpha" ? "beta" : "alpha";
    const own = root.view.tray.posted.find((one) =>
      one.input.text.startsWith(`${named} failed`),
    );
    const sibling = root.view.tray.posted.find((one) =>
      one.input.text.startsWith(`${other} failed`),
    );

    expect(named).toMatch(/^(alpha|beta)$/);
    expect(root.view.tray.removed).toEqual([own?.id]);
    expect(sibling?.input.action?.label).toBe("Show");
    expect(ended?.input.action?.label).toBe("Show");
  });

  it("attaches Open log to the Scan failed message when the whole scan fails in the scanner", async () => {
    const { root, opened, host } = await begin(
      { alpha: {} },
      {
        alignedWallClock: true,
        override: {
          "recognizer-scan-typescript": failingWith(
            typescriptScanner(),
            "boom\n",
          ),
        },
      },
    );

    host.run(null);
    await settledRun(root, opened);
    await reaches(root, postedText(root, /^Scan failed/));
    await root.service.signal(500);

    const ended = root.view.tray.posted.find((one) =>
      /^Scan failed/.test(one.input.text),
    );
    const attached = root.view.tray.attached.filter(
      (one) => one.extra.label === "Open log",
    );

    expect(attached.map((one) => one.id)).toContain(ended?.id);
  });

  it("attaches nothing to a failure posted before a stopped run ends", async () => {
    const gate = gated();
    const { root, opened, host } = await begin({
      alpha: { fails: true },
      beta: { gate },
    });

    host.run(null);
    await reaches(root, () =>
      Object.keys(host.runState().failures).length === 1 ? true : undefined,
    );
    await reaches(root, postedText(root, /^alpha failed/));
    host.stop();
    await settledRun(root, opened);

    expect(
      root.view.tray.posted.some((one) => /^alpha failed/.test(one.input.text)),
    ).toBe(true);
    expect(root.view.tray.attached).toEqual([]);
  });

  it("reports a missing or failed command as one Scan failed message and clears the footer", async () => {
    const replies: Record<string, unknown> = {};
    const idle = { activeMs: 3_600_000, idleMs: 3_600_000 };
    const missing = await begin({ alpha: {} }, { replies, polls: idle });

    replies["scan.start"] = {
      unavailable: { kind: "missing", hint: "install it" },
    };
    missing.host.run(null);

    await reaches(
      missing.root,
      postedText(missing.root, /^Scan failed - install it/),
    );
    await reaches(missing.root, () =>
      missing.root.view.progress.at(-1) === null ? true : undefined,
    );
    await missing.root.service.signal(500);

    const missingTexts = missing.root.view.tray.posted.map(
      (one) => one.input.text,
    );

    expect(
      missingTexts.filter((one) => one === "Scan failed - install it"),
    ).toHaveLength(1);
    expect(missingTexts.some((one) => /exited non-zero/.test(one))).toBe(false);
    expect(missing.root.view.progress.at(-1)).toBeNull();

    const rejects: Record<string, string> = {};
    const failed = await begin({ alpha: {} }, { rejects, polls: idle });

    rejects["scan.start"] = "bad flag";
    failed.host.run(null);

    await reaches(
      failed.root,
      postedText(failed.root, /^Scan failed - bad flag/),
    );
    await reaches(failed.root, () =>
      failed.root.view.progress.at(-1) === null ? true : undefined,
    );
    await failed.root.service.signal(500);

    const failedTexts = failed.root.view.tray.posted.map(
      (one) => one.input.text,
    );

    expect(
      failedTexts.filter((one) => one === "Scan failed - bad flag"),
    ).toHaveLength(1);
    expect(failedTexts.some((one) => /exited non-zero/.test(one))).toBe(false);
    expect(failed.root.view.progress.at(-1)).toBeNull();
  });

  it("loads the explorer once for a two-sensor scan with describe on, whatever the number of sense entries", async () => {
    const { root, opened, host } = await begin(
      { alpha: {}, beta: {} },
      {
        alignedWallClock: true,
        held: ["run"],
        describer: describerProgram(),
        ticks: { ...FRESH, describe: true },
      },
    );
    const loaded = root.view.explorer()?.loads.length ?? 0;

    root.delivery.discard("run");

    const records = root.delivery.hold("run");
    const states = root.delivery.hold("state");

    host.run(null);
    await settledRun(root, opened);
    states.release();
    records.release(endedRecord);
    await reaches(root, () =>
      (root.view.explorer()?.loads.length ?? 0) > loaded &&
      postedText(root, /^Describe wrote 15 lines/)() !== undefined
        ? true
        : undefined,
    );
    await root.service.signal(1500);

    expect((root.view.explorer()?.loads.length ?? 0) - loaded).toBe(1);
    expect(
      root.view.tray.posted.filter((one) =>
        /^Describe wrote 15 lines/.test(one.input.text),
      ),
    ).toHaveLength(1);
  });

  it("shows the detail of a scan that ran nothing it was asked to run", async () => {
    const { root, opened, host } = await begin(
      { alpha: {} },
      {
        alignedWallClock: true,
        describer: describerProgram(),
        ticks: { ...FRESH, describe: true },
      },
    );

    host.run(null);
    await settledRun(root, opened);
    await reaches(root, postedText(root, /^Describe wrote 15 lines/));

    const second = root.service.started.length;

    host.run(null);
    await settledRun(root, second);
    await reaches(
      root,
      postedText(root, /^Scan failed - describe did not run/),
    );

    const texts = root.view.tray.posted.map((one) => one.input.text);

    expect(
      texts.filter(
        (one) =>
          one === "Scan failed - describe did not run: it ran no entries",
      ),
    ).toHaveLength(1);
    expect(texts.some((one) => /exited non-zero/.test(one))).toBe(false);
    expect(root.view.progress.at(-1)).toBeNull();
  });

  it("opens the explorer from the cache when the service's outcome arrives before any run record", async () => {
    const adopted: string[] = [];
    const { root } = await begin(
      { alpha: {} },
      {
        held: ["run"],
        polls: { activeMs: 10, idleMs: 10 },
        record: (command) => {
          if (command === "adopt_scan") {
            adopted.push(command);
          }
        },
      },
    );

    expect(root.view.explorers).toHaveLength(1);
    expect(adopted).toEqual(["adopt_scan"]);
    expect(root.view.tray.posted).toEqual([]);
  });

  it("adopts the finished scan into an open explorer when the service's outcome arrives before any run record", async () => {
    const adopted: string[] = [];
    const { root, opened, host } = await begin(
      { alpha: {} },
      {
        alignedWallClock: true,
        held: ["run"],
        record: (command) => {
          if (command === "adopt_scan") {
            adopted.push(command);
          }
        },
      },
    );

    adopted.length = 0;
    root.delivery.discard("run");

    const records = root.delivery.hold("run");
    const states = root.delivery.hold("state");

    host.run(null);
    await settledRun(root, opened);
    states.release();
    records.release(endedRecord);
    await reaches(root, postedText(root, /^Scan complete/));

    expect(adopted).toEqual(["adopt_scan"]);
    expect(root.view.explorer()?.loads).toHaveLength(2);
    expect(root.view.tray.posted.map((one) => one.input.text)).toEqual([
      "Scan started - Alpha, Structural analysis",
      expect.stringMatching(/^Scan complete/),
    ]);
  });

  it("ends the run with a later command-line scan's stopped record when it lands after the own scan finished", async () => {
    const gate = gated();
    const { root, opened, host } = await begin(
      { alpha: { gate } },
      { alignedWallClock: true, held: ["run"] },
    );

    root.delivery.discard("run");

    const records = root.delivery.hold("run");

    host.run(null);
    gate.open();
    await settledRun(root, opened);
    gate.hold();

    const at = root.io.timers.now() + 1000;
    const stoppedRecord = (endedAfterMs: number) =>
      JSON.stringify({
        version: 6,
        run_id: "run-stopped-later",
        pid: 4242,
        pgid: 4242,
        started_at: new Date(at).toISOString(),
        started_by: "cli",
        repository: root.repository,
        sensors: ["alpha"],
        describe: false,
        suites: {},
        phase: "stopped",
        ended_at: new Date(at + endedAfterMs).toISOString(),
        exit: 143,
        gaps: [],
        failure: null,
        commit: "abc1234",
        ran: null,
        languages: null,
      });
    const marker = `${root.repository}/.recognizer/cache/scan-running.json`;

    root.io.files.writeFile(marker, stoppedRecord(300));
    await root.service.signal(3000);

    records.release(endedRecord);
    await root.service.signal(1500);

    expect(host.running()).toBe(false);
    expect(root.view.progress.at(-1)).toBeNull();

    root.io.files.writeFile(marker, stoppedRecord(900));
    await root.service.signal(3000);

    expect(host.running()).toBe(false);
    expect(root.view.progress.at(-1)).toBeNull();
  });

  it("attaches Open log to a failed describe message once the run ends with a log", async () => {
    const { root, opened, host } = await begin(
      { alpha: {} },
      {
        alignedWallClock: true,
        describer: describerFailing({ "": "no" }),
        ticks: { ...FRESH, describe: true },
      },
    );

    host.run(null);
    await settledRun(root, opened);
    await reaches(root, postedText(root, /^Describe wrote/));
    await root.service.signal(500);

    const described = root.view.tray.posted.find((one) =>
      /^Describe wrote 0 lines, 4 files failed\./.test(one.input.text),
    );
    const attached = root.view.tray.attached.filter(
      (one) => one.extra.label === "Open log",
    );

    const ended = root.view.tray.posted.find((one) =>
      /^Scan failed/.test(one.input.text),
    );

    expect(described?.input.action?.label).toBe("Show");
    expect(ended).toBeDefined();
    expect(attached.map((one) => one.id).sort()).toEqual(
      [ended?.id, described?.id].sort(),
    );
  });

  it("posts no error message for a sensor entry that ended because the user pressed Stop", async () => {
    const gate = gated();
    const { root, opened, host } = await begin({ alpha: { gate } });

    host.run(null);
    await reaches(root, () =>
      host.runState().started === "alpha" ? true : undefined,
    );
    host.stop();
    await settledRun(root, opened);

    expect(host.runView?.().progress.stopped).toBe(true);
    expect(posts(root).filter((one) => one.input.kind === "error")).toEqual([]);
  });

  it("keeps an armed test-running sensor's tick when the installed-sensors read fails before any good list", async () => {
    const { root, host } = await begin(TESTING_SENSORS, {
      failing: ["repository.watch"],
      ticks: { ...FRESH, ticked: ["alpha"], remembered: true },
    });

    host.setTicks({
      ...host.ticks(),
      ticked: ["alpha"],
      armed: ["mut"],
      suites: SUITE_TICKS,
    });
    await root.service.signal(10);

    expect(root.ticksWritten.at(-1)?.ticked).toEqual(["alpha", "mut"]);
  });

  it("builds the plan from the remembered ticks and remembers a repository's first ticks", async () => {
    const { root, opened, host } = await begin(
      { alpha: {}, beta: {} },
      {
        describer: describerProgram(),
        ticks: { ...FRESH, describe: true },
      },
    );

    host.run(null);
    await settledRun(root, opened);

    expect(root.service.started.slice(opened)).toMatchObject([
      {
        describe: "stale",
        sense: ["alpha", "beta", "structure"],
      },
    ]);
    expect(root.service.started[opened]?.modules ?? null).toBeNull();
    expect(root.ticksWritten).toMatchObject([{ describe: true }]);
    expect(root.ticksWritten[0]?.ticked).toEqual(
      expect.arrayContaining(["alpha", "beta"]),
    );

    const written = root.ticksWritten.length;

    host.run(null);
    await settledRun(root, opened + 1);

    expect(root.ticksWritten).toHaveLength(written);
  });

  it("runs only the structure scan on open and leaves the remembered ticks alone", async () => {
    const { root, opened, host } = await begin(
      { alpha: {}, beta: {} },
      { describer: describerProgram(), ticks: { ...FRESH, describe: true } },
    );

    host.run(null);
    await settledRun(root, opened);

    const written = [...root.ticksWritten];
    const before = host.ticks();

    host.run(null, OPEN_RUN);
    await settledRun(root, opened + 1);

    expect(root.service.started[opened + 1]).toMatchObject({
      describe: false,
      sense: [],
    });
    expect(root.service.started[opened + 1]?.modules ?? null).toBeNull();
    expect(root.ticksWritten).toEqual(written);
    expect(host.ticks()).toEqual(before);
    expect(before.describe).toBe(true);
  });

  it("clears a sensor's diagnosis when a later run finishes it ok", async () => {
    const mode = { refused: true };
    const hold = gated();
    const refused = sensorProgram("alpha", {
      before: [
        event({
          event: "diagnosis",
          code: "tool-missing",
          text: "cargo-llvm-cov is missing",
        }),
      ],
      after: [],
      fails: true,
      gate: hold,
    });
    const second = gated();
    const ok = sensorProgram("alpha", { gate: second });
    const beta = gated();
    const { config, programs } = sensorsOf({ alpha: {}, beta: { gate: beta } });
    const { root, opened, host } = await begin(
      { alpha: {}, beta: { gate: beta } },
      {
        config,
        programs: {
          ...programs,
          "recognizer-sense-alpha": (call) =>
            call.args[0] === "run" && mode.refused ? refused(call) : ok(call),
        },
      },
    );

    host.run(null);
    await walk(root, host, [
      ["alpha", hold],
      ["beta", beta],
    ]);
    await settledRun(root, opened);

    expect(host.runState().diagnoses).toMatchObject({
      alpha: { code: "tool-missing" },
    });

    mode.refused = false;
    beta.hold();
    host.run(null);
    await walk(root, host, [
      ["alpha", second],
      ["beta", beta],
    ]);
    await settledRun(root, opened + 1);

    expect(host.runState().diagnoses).toEqual({});
    expect(host.runState().failures).toEqual({});
  });

  it("posts exactly one tray message for a failed sensor entry, not one per refresh", async () => {
    const alpha = gated();
    const beta = gated();
    const { root, opened, host } = await begin({
      alpha: { gate: alpha, fails: true },
      beta: { gate: beta },
    });

    host.run(null);
    await walk(root, host, [
      ["alpha", alpha],
      ["beta", beta],
    ]);
    await settledRun(root, opened);
    await reaches(root, () =>
      posts(root).some((one) => one.input.kind === "error") ? true : undefined,
    );
    host.refresh();
    await root.service.signal(50);

    expect(
      posts(root).filter((one) => one.input.kind === "error"),
    ).toHaveLength(1);
    expect(posts(root)[0]?.input.text).toMatch(/^alpha failed: /);
  });

  it("runs Descriptions as running while the describe phase is open and waiting before it", async () => {
    const hold = gated();
    const gate = gated();
    const beta = gated();
    const { root, opened, host } = await begin(
      { alpha: { gate }, beta: { gate: beta } },
      {
        describer: describerProgram(hold),
        ticks: { ...FRESH, describe: true },
      },
    );
    const seen: { running: readonly string[]; started: string | null }[] = [];

    host.run(null);
    await reaches(root, () =>
      host.runState().started === "describe" ? true : undefined,
    );
    seen.push({
      running: host.runState().running,
      started: host.runState().started,
    });
    hold.open();
    await reaches(root, () =>
      host.runState().started === "alpha" ? true : undefined,
    );
    seen.push({
      running: host.runState().running,
      started: host.runState().started,
    });
    gate.open();
    beta.open();
    await settledRun(root, opened);

    expect(seen[0]).toEqual({
      running: ["describe", "alpha", "beta", "structure"],
      started: "describe",
    });
    expect(seen[1]?.running).not.toContain("describe");
    expect(seen[1]?.started).toBe("alpha");
  });

  it("says Stopped, keeps what was written and settles after a stop", async () => {
    const gate = gated();
    const { root, opened, host } = await begin(
      { alpha: { gate } },
      { describer: describerProgram(), ticks: { ...FRESH, describe: true } },
    );
    const loads = root.view.explorer()?.loads.length ?? 0;

    host.run(null);
    await reaches(root, () =>
      host.runState().started === "describe" ||
      host.runState().started === "alpha"
        ? true
        : undefined,
    );
    host.stop();
    await settledRun(root, opened);

    expect(root.view.progress.at(-1)).toBeNull();
    expect(host.running()).toBe(false);
    expect(root.view.explorer()?.loads.length ?? 0).toBeGreaterThanOrEqual(
      loads,
    );
  });

  describe("opening from the cache when the scan fails", () => {
    const cachedScan = (over: Record<string, unknown> = {}) => ({
      ".recognizer/cache/scan.typescript.json": JSON.stringify({
        ...committedScan(),
        ...over,
      }),
    });

    const failingOpen = async (files: Record<string, string>) => {
      const order: string[] = [];
      const { config, programs } = sensorsOf({ alpha: {} });
      const root = await inProcessAppRoot({
        config,
        programs,
        failing: ["scan.start"],
        files: { ...sampleFiles(), ...files },
        ticks: FRESH,
      });
      const { footer, explorers } = root.view;
      const post = footer.post.bind(footer);
      const push = explorers.push.bind(explorers);

      footer.post = (input) => {
        order.push(`post:${input.text}`);

        return post(input);
      };
      explorers.push = (...items) => {
        order.push("explorer");

        return push(...items);
      };

      await reaches(root, () =>
        root.view.explorer() !== null ||
        root.view.messages.some((one) => one.isError)
          ? true
          : undefined,
      );
      await root.service.signal(500);

      return { root, order };
    };

    it("builds the explorer from the cache and reports the failure once", async () => {
      const { root, order } = await failingOpen(cachedScan());

      expect(root.view.explorer()).not.toBeNull();
      expect(order).toContain("explorer");
      expect(
        order.filter((one) =>
          /^post:Scan failed.*scan\.start failed/.test(one),
        ),
      ).toHaveLength(1);
      expect(order.some((one) => /exited non-zero/.test(one))).toBe(false);
    });

    it("blocks with no explorer when nothing is cached", async () => {
      const { root } = await failingOpen({});

      expect(root.view.explorer()).toBeNull();
      expect(
        root.view.messages.some((one) => /scan\.start failed/.test(one.text)),
      ).toBe(true);
    });

    it("blocks when the viewer refuses the cache", async () => {
      const { root } = await failingOpen(cachedScan({ schema_version: 9 }));

      expect(root.view.explorer()).toBeNull();
      expect(
        root.view.messages.some((one) => /scan\.start failed/.test(one.text)),
      ).toBe(true);
    });

    it("leaves an open explorer alone", async () => {
      const failing: string[] = [];
      const { root, opened, host } = await begin(
        { alpha: {} },
        { failing, files: { ...sampleFiles(), ...cachedScan() } },
      );
      const explorers = root.view.explorers.length;
      const loads = root.view.explorer()?.loads.length ?? 0;

      failing.push("scan.start");
      host.run(null, OPEN_RUN);
      await reaches(root, postedText(root, /scan\.start failed/));
      await root.service.signal(500);

      expect(
        root.view.tray.posted.some((one) =>
          /scan\.start failed/.test(one.input.text),
        ),
      ).toBe(true);
      expect(root.view.explorers.length).toBe(explorers);
      expect(root.view.explorer()?.loads.length).toBe(loads);
      expect(opened).toBeGreaterThan(0);
    });
  });

  it("keeps the old explorer when adopting fails", async () => {
    const failing: string[] = [];
    const { root, opened, host } = await begin({ alpha: {} }, { failing });
    const explorers = root.view.explorers.length;

    failing.push("adopt_scan");
    host.run(null);
    await settledRun(root, opened);
    await root.service.signal(500);

    expect(root.view.explorers.length).toBe(explorers);
    expect(
      root.view.tray.posted.some((one) =>
        /adopt_scan failed/.test(one.input.text),
      ),
    ).toBe(true);
  });

  it("refreshes the sensors without scanning, carrying the state", async () => {
    const { root, opened, host } = await begin({ alpha: {} });
    const explorers = root.view.explorers.length;

    setBaseline(root, ["p0"]);
    host.refresh();
    await reaches(root, loadsReach(root, 2));

    expect(root.service.started.length).toBe(opened);
    expect(root.view.explorers.length).toBe(explorers);
    expect(baselines(root)).toEqual([null, [entry("p0")]]);
  });

  it("replaces once and skips a refresh whose sensed data equals the last replaced", async () => {
    const { root, host } = await begin({ alpha: {} });

    for (let turn = 0; turn < 5; turn++) {
      host.refresh();
      await root.service.signal(100);
    }

    expect(root.view.explorers.length).toBe(1);
    expect(root.view.explorer()?.loads).toHaveLength(1);
    expect(root.view.explorer()?.carries).toBe(0);
  });

  it("replaces once when two refreshes sense the same new data at the same time", async () => {
    const hold = new Gate();
    const { root, host } = await begin(
      { alpha: {} },
      { holds: { "inputs.read": hold } },
    );

    hold.hold();
    setBaseline(root, ["p0"]);
    host.refresh();
    host.refresh();
    await root.service.signal(100);
    hold.open();
    await reaches(root, loadsReach(root, 2));
    await root.service.signal(200);

    expect(root.view.explorer()?.loads).toHaveLength(2);
    expect(baselines(root)).toEqual([null, [entry("p0")]]);
  });

  it("replaces again when a refresh senses changed data", async () => {
    const { root, host } = await begin({ alpha: {} });

    setBaseline(root, ["p0"]);
    host.refresh();
    await reaches(root, loadsReach(root, 2));
    setBaseline(root, ["p1"]);
    host.refresh();
    await reaches(root, loadsReach(root, 3));

    expect(baselines(root)).toEqual([null, [entry("p0")], [entry("p1")]]);
  });

  it("compares a refresh with the data a scan run replaced", async () => {
    const { root, opened, host } = await begin({ alpha: {} });

    host.run(null);
    await settledRun(root, opened);
    await root.service.signal(200);

    const loads = root.view.explorers.flatMap((one) => one.loads).length;

    host.refresh();
    await root.service.signal(200);

    expect(root.view.explorers.flatMap((one) => one.loads)).toHaveLength(loads);
  });

  it("updates in place when only sensor results change, never replacing after the first scan", async () => {
    const { root, host } = await begin({ alpha: {} });

    for (const [turn, ids] of [["p0"], ["p1"], ["p2"]].entries()) {
      setBaseline(root, ids);
      host.refresh();
      await reaches(root, loadsReach(root, turn + 2));
    }

    expect(root.view.explorers.length).toBe(1);
    expect(root.view.explorer()?.carries).toBe(0);
    expect(baselines(root)).toEqual([
      null,
      [entry("p0")],
      [entry("p1")],
      [entry("p2")],
    ]);
  });

  it("updates in place from a sensor-only scan run after the first scan", async () => {
    const { root, opened, host } = await begin({ alpha: {} });

    host.run(null);
    await settledRun(root, opened);
    await root.service.signal(200);

    expect(root.view.explorers.length).toBe(1);
    expect(root.view.explorer()?.carries).toBe(0);
    expect(root.view.explorer()?.loads.length).toBeGreaterThan(1);
  });

  it("replaces with the carried value when the loaded structure changes", async () => {
    const { root, opened, host } = await begin({ alpha: {} });

    root.io.files.writeFile(
      `${root.repository}/api/src/extra.ts`,
      "export const extra = 1;\n",
    );
    host.run(null);
    await settledRun(root, opened);
    await reaches(root, () =>
      root.view.explorers.length === 2 ? true : undefined,
    );

    expect(root.view.explorers[0]?.carries).toBe(1);
    expect(root.view.explorers[1]?.carries).toBe(0);
  });

  it("falls back to replace when update returns false", async () => {
    const { root } = await begin({ alpha: {} });

    root.assignFolder();
    await reaches(root, () =>
      root.view.explorers.length === 2 ? true : undefined,
    );

    expect(root.view.explorers[0]?.carries).toBe(0);
    expect(root.view.explorers[1]?.carries).toBe(0);
    expect(root.view.explorers[1]?.loads).toHaveLength(1);
  });

  it("builds one explorer, loaded once and carrying nothing, from the open scan", async () => {
    const { root } = await begin({ alpha: {} });

    expect(root.view.explorers.length).toBe(1);
    expect(root.view.explorer()?.loads).toHaveLength(1);
    expect(root.view.explorer()?.carries).toBe(0);
  });

  it("refreshes nothing when there is nothing loaded", async () => {
    const { config, programs } = sensorsOf({ alpha: {} });
    const root = await inProcessAppRoot({
      config,
      programs,
      files: sampleFiles(),
      ticks: FRESH,
      folderKnown: false,
    });

    await root.service.signal(1000);
    setBaseline(root, ["p0"]);
    await root.service.signal(1000);

    expect(root.view.explorers).toHaveLength(0);
  });

  it("does not present a refresh as running and starts no scan or sensor run", async () => {
    const hold = new Gate();
    const { root, opened, host } = await begin(
      { alpha: {} },
      { holds: { "inputs.read": hold } },
    );

    hold.hold();
    setBaseline(root, ["p0"]);
    host.refresh();
    await root.service.signal(100);

    expect(host.running()).toBe(false);
    expect(host.external?.()).toBe(false);
    hold.open();
    await reaches(root, loadsReach(root, 2));

    expect(host.running()).toBe(false);
    expect(root.service.started.length).toBe(opened);
  });

  it("a_refresh_is_a_render_of_the_newest_revision", async () => {
    const hold = new Gate();
    const { root, host } = await begin(
      { alpha: {} },
      { holds: { "inputs.read": hold } },
    );

    hold.hold();
    setBaseline(root, ["revision-1"]);
    host.refresh();
    await root.service.signal(100);
    setBaseline(root, ["revision-2"]);
    host.refresh();
    await root.service.signal(100);
    hold.open();
    await reaches(root, () =>
      baselines(root).at(-1)?.[0] === entry("revision-2") ? true : undefined,
    );

    expect(baselines(root).at(-1)).toEqual([entry("revision-2")]);
  });

  it("renders a refresh during a run from the newest revision, deferring nothing", async () => {
    const hold = new Gate();
    const { root, opened, host } = await begin({ alpha: { gate: hold } });

    hold.hold();
    host.run(null);
    await reaches(root, () =>
      host.runState().started === "alpha" ? true : undefined,
    );
    setBaseline(root, ["during"]);
    host.refresh();
    await reaches(root, () =>
      baselines(root).some((one) => one?.[0] === entry("during"))
        ? true
        : undefined,
    );
    hold.open();
    await settledRun(root, opened);

    expect(baselines(root).some((one) => one?.[0] === entry("during"))).toBe(
      true,
    );
  });

  it("does not read again after a scan when no input changed while it ran", async () => {
    const { root, opened, host } = await begin({ alpha: {}, beta: {} });

    host.run(null);
    await settledRun(root, opened);

    const after = root.view.explorer()?.loads.length ?? 0;

    await root.service.signal(50);

    expect(root.view.explorer()?.loads.length ?? 0).toBe(after);
  });

  it("writes a test-running sensor's tick with the others and keeps it after every Scan however it ends", async () => {
    for (const ending of ["ok", "bad-flag"] as const) {
      const mode: Mode = { scanner: "ok" };
      const { root, opened, host } = await begin(TESTING_SENSORS, { mode });

      host.setTicks({
        ...host.ticks(),
        armed: ["mut"],
        onlyView: false,
        suites: SUITE_TICKS,
        folds: ["mut"],
      });
      await root.service.signal(10);

      expect(Object.keys(host.ticks().suites)).not.toEqual([]);
      expect(host.ticks().folds).not.toEqual([]);

      mode.scanner = ending;
      host.run(null);
      await settledRun(root, opened);

      expect(root.service.started[opened]?.sense).toContain("mut");
      expect(root.ticksWritten.at(-1)?.ticked).toContain("mut");
      expect(host.ticks().armed).toEqual(["mut"]);
      expect(host.ticks().suites).toEqual(SUITE_TICKS);
      expect(host.ticks().folds).toEqual(["mut"]);
      expect(root.ticksWritten.at(-1)?.suites).toEqual(SUITE_TICKS);
      expect(root.ticksWritten.at(-1)?.folds).toEqual(["mut"]);
    }
  });

  it("hands the port a stale plan's test-running sensor that is armed", async () => {
    const { root, opened, host } = await begin(TESTING_SENSORS);
    const stale = await stalePlan(root, host, ["mut"]);

    host.setTicks({ ...host.ticks(), armed: ["mut"], suites: SUITE_TICKS });
    await root.service.signal(10);
    host.run(null, stale);
    await settledRun(root, opened);

    expect(root.service.started[opened]?.sense).toEqual(["mut"]);
  });

  it("does not hand the port a stale plan's test-running sensor that is not armed", async () => {
    const { root, opened, host } = await begin(TESTING_SENSORS);
    const stale = await stalePlan(root, host, ["mut", "alpha"]);

    host.setTicks({ ...host.ticks(), armed: [], suites: SUITE_TICKS });
    await root.service.signal(10);

    expect(stale.plan.sense).toContain("mut");

    host.run(null, stale);
    await settledRun(root, opened);

    expect(root.service.started[opened]?.sense).toEqual(["alpha"]);
    expect(root.service.started[opened]?.suites).toEqual({});
  });

  it("keeps both sensors' armed entries and suite ticks after a Scan", async () => {
    const { root, opened, host } = await begin({
      crap: { runsTests: true, suites: BOTH_SUITES },
      mut: {
        runsTests: true,
        suites: [{ name: "unit", language: "python" }],
      },
    });
    const suites = {
      crap: { ticked: ["unit", "web"], known: ["unit", "web"] },
      mut: { ticked: ["unit"], known: ["unit"] },
    };

    host.setTicks({
      ...host.ticks(),
      armed: ["crap"],
      suites,
      folds: ["crap", "mut"],
    });
    await root.service.signal(10);

    expect(Object.keys(host.ticks().suites)).toEqual(["crap", "mut"]);

    host.run(null);
    await settledRun(root, opened);

    expect(root.service.started[opened]?.sense).toEqual(["structure", "crap"]);
    expect(root.service.started[opened]?.suites).toEqual({
      crap: ["unit", "web"],
    });
    expect(host.ticks().armed).toEqual(["crap"]);
    expect(host.ticks().suites).toEqual(suites);
    expect(host.ticks().folds).toEqual(["crap", "mut"]);
  });

  it("re-reads the sensor findings after a stopped Scan", async () => {
    const gate = gated();
    const { root, opened, host } = await begin({ alpha: { gate } });
    const delivered = () =>
      (root.view.explorer()?.loads.length ?? 0) +
      (root.view.explorer()?.ages.length ?? 0);
    const before = delivered();

    host.run(null);
    await reaches(root, () =>
      host.runState().started === "alpha" ? true : undefined,
    );
    host.stop();
    await settledRun(root, opened);

    expect(delivered()).toBeGreaterThan(before);
  });

  it("delivers the structure file's new time to the explorer without loading it again", async () => {
    const { root, opened, host } = await begin(
      { alpha: {}, beta: {} },
      {
        alignedWallClock: true,
        held: ["run"],
        describer: describerProgram(),
        ticks: { ...FRESH, describe: true },
      },
    );
    const explorer = root.view.explorer();
    const loads = explorer?.loads.length ?? 0;

    root.delivery.discard("run");

    const records = root.delivery.hold("run");
    const states = root.delivery.hold("state");

    host.run(null);
    await settledRun(root, opened);
    states.release();
    records.release(endedRecord);
    await root.service.signal(1500);

    const last = root.view.explorer()?.loads.at(-1);
    const structure = last?.sensors.find((one) => one.name === "structure");

    expect((root.view.explorer()?.loads.length ?? 0) - loads).toBe(1);
    expect(structure).toMatchObject({ status: "ran" });
  });

  it("keeps the ticks as set when the Scan fails or is stopped", async () => {
    for (const ending of ["bad-flag", "stopped"] as const) {
      const mode: Mode = { scanner: "ok" };
      const gate = gated();
      const { root, opened, host } = await begin(
        { ...TESTING_SENSORS, alpha: { gate } },
        { mode },
      );

      host.setTicks({
        ...host.ticks(),
        armed: ["mut"],
        onlyView: false,
        suites: SUITE_TICKS,
        folds: ["mut"],
      });
      await root.service.signal(10);

      expect(Object.keys(host.ticks().suites)).not.toEqual([]);

      if (ending === "bad-flag") {
        mode.scanner = ending;
        gate.open();
        host.run(null);
      } else {
        host.run(null);
        await reaches(root, () =>
          host.runState().started === "alpha" ? true : undefined,
        );
        host.stop();
      }

      await settledRun(root, opened);

      expect(host.ticks().armed).toEqual(["mut"]);
      expect(host.ticks().suites).toEqual(SUITE_TICKS);
      expect(host.ticks().folds).toEqual(["mut"]);
    }
  });

  describe("unregistered plugins", () => {
    it("keeps a remembered tick for an unregistered sensor and describe out of the plan", async () => {
      const { root, opened, host } = await begin(
        { alpha: {} },
        { ticks: { ...FRESH, describe: true } },
      );

      expect(host.ticks().describe).toBe(true);
      expect(host.ticks().ticked).toBeNull();

      host.setTicks({ ...host.ticks(), ticked: ["alpha", "beta"] });
      await root.service.signal(10);
      host.run(null);
      await settledRun(root, opened);

      expect(host.ticks().ticked).toEqual(["alpha", "beta"]);
      expect(root.service.started[opened]?.sense).toEqual(["alpha"]);
      expect(root.service.started[opened]?.describe).toBe(false);
    });
  });

  it("sends the file scope in the plan and remembers the switch", async () => {
    const scope = Object.keys(sampleFiles())
      .filter((path) => path.endsWith(".ts"))
      .slice(0, 2);
    const { root, opened, host } = await begin(
      { alpha: {}, beta: {} },
      { describer: describerProgram(), ticks: { ...FRESH, describe: true } },
    );

    host.setTicks({ ...host.ticks(), onlyView: true });
    await root.service.signal(10);
    host.run(scope);
    await settledRun(root, opened);

    expect(root.ticksWritten.at(-1)?.onlyView).toBe(true);
    expect(root.service.started[opened]?.modules).toEqual(scope);
  });

  it("sends no scope when none is given or nothing but extraction would run", async () => {
    const { root, opened, host } = await begin(
      { alpha: {} },
      { ticks: { ...FRESH, sensors: false, ticked: [] } },
    );

    host.run(null);
    await settledRun(root, opened);
    host.run(["a.ts"]);
    await settledRun(root, opened + 1);

    expect(
      root.service.started.slice(opened).map((plan) => plan.modules ?? null),
    ).toEqual([null, null]);
  });

  it("reads the remembered switch back from the port", async () => {
    const first = await begin({ alpha: {} });

    first.host.setTicks({ ...first.host.ticks(), onlyView: true });
    await first.root.service.signal(10);

    const written = first.root.ticksWritten.at(-1);
    const again = await begin(
      { alpha: {} },
      { ticks: { ...FRESH, ...written } },
    );

    expect(written?.onlyView).toBe(true);
    expect(again.host.ticks().onlyView).toBe(true);
  });

  it("writes the ticks through the port when they change", async () => {
    const { root, host } = await begin({ alpha: {}, beta: {} });
    const before = root.ticksWritten.length;
    const next = {
      describe: true,
      ticked: null,
      armed: [],
      onlyView: false,
      suites: {},
      folds: [],
    };

    host.setTicks(next);
    await root.service.signal(10);

    expect(root.ticksWritten.slice(before)).toEqual([
      {
        describe: true,
        ticked: ["alpha", "beta", "structure"],
        onlyView: false,
        suites: {},
        folds: [],
      },
    ]);
    expect(host.ticks()).toEqual(next);
  });

  it("posts a failed sensor as an error whose Show reaches the sensor row", async () => {
    const alpha = gated();
    const beta = gated();
    const { programs } = sensorsOf({ alpha: { gate: alpha } });
    const { root, opened, host } = await begin(
      { alpha: { gate: alpha }, beta: { gate: beta } },
      {
        override: {
          "recognizer-sense-alpha": failingWith(
            programs["recognizer-sense-alpha"] as Program,
            "boom",
          ),
        },
      },
    );

    host.run(null);
    await walk(root, host, [
      ["alpha", alpha],
      ["beta", beta],
    ]);
    await settledRun(root, opened);
    await reaches(root, () =>
      posts(root).some((one) => one.input.text.startsWith("alpha"))
        ? true
        : undefined,
    );

    const failure = posts(root).find((one) =>
      one.input.text.startsWith("alpha"),
    )?.input;

    expect(failure).toMatchObject({
      kind: "error",
      text: "alpha failed: boom",
    });
    expect(failure?.key).toBeUndefined();
    expect(failure?.action?.label).toBe("Show");

    failure?.action?.run();

    expect(root.view.explorer()?.shown.map((one) => one.kind)).toContain(
      "sensor",
    );
  });

  describe("the describe result of a scan the command line started", () => {
    const outcomeOf = async (
      reasons: Record<string, string> | null,
      modules: string[],
      describe: boolean,
    ) => {
      const gate = gated();
      const { root } = await begin(
        { alpha: { gate } },
        {
          describer:
            reasons === null ? describerProgram() : describerFailing(reasons),
          ticks: { ...FRESH, describe },
          held: ["run"],
        },
      );

      root.delivery.discard("run");

      const other = startExternal(root, {
        describe: describe ? "stale" : false,
        sense: ["alpha"],
        ...(modules.length === 0 ? {} : { modules }),
      });

      await untilTogether(root, other, postedText(root, /^Scan started/));
      gate.open();
      await untilTogether(
        root,
        other,
        postedText(root, /^Scan (complete|failed)/),
      );
      await root.service.signal(500);

      return root;
    };

    it("posts the describe result as info with no action when nothing failed", async () => {
      const root = await outcomeOf(
        null,
        ["api/src/place.ts", "api/src/types.ts"],
        true,
      );

      expect(posts(root).at(-1)?.input).toEqual({
        kind: "info",
        text: "Describe wrote 2 lines, 0 files failed.",
      });
    });

    it("posts the describe result with Show on the first failed file", async () => {
      const root = await outcomeOf(
        {
          "api/src/place.ts": "x",
          "api/src/types.ts": "y",
          "web/src/main.tsx": "z",
        },
        [
          "api/src/index.ts",
          "api/src/place.ts",
          "api/src/types.ts",
          "web/src/main.tsx",
        ],
        true,
      );
      const result = posts(root).find((one) =>
        one.input.text.startsWith("Describe"),
      )?.input;

      expect(result?.text).toBe("Describe wrote 1 lines, 3 files failed.");
      expect(result?.action?.label).toBe("Show");

      result?.action?.run();

      expect(root.view.explorer()?.shown.map((one) => one.kind)).toContain(
        "module",
      );
    });

    it("posts nothing about describe when no describe phase ran", async () => {
      const root = await outcomeOf(null, [], false);

      expect(
        posts(root).some((one) => one.input.text.startsWith("Describe")),
      ).toBe(false);
    });
  });

  describe("the describe confirmation", () => {
    const asking = async () => {
      const answers: unknown[] = [];
      const gate = gated();
      const { root, host } = await begin(
        { alpha: { gate } },
        {
          describer: describerProgram(),
          ticks: { ...FRESH, describe: true },
          record: (command, args) => {
            if (command === "core_call" && args.op === "confirm.answer") {
              answers.push((args.args as { describe: unknown }).describe);
            }
          },
        },
      );
      const other = startExternal(root, {
        describe: "stale",
        sense: ["alpha"],
        confirmAbove: 0,
      });

      await untilTogether(root, other, () =>
        host.describeAsk() === null ? undefined : true,
      );

      return { root, host, other, answers, gate };
    };

    const cleared = (host: { describeAsk(): unknown }) => () =>
      host.describeAsk() === null ? true : undefined;

    const finished = (
      root: Root,
      other: { advance(ms: number): Promise<void> },
      gate: Gate,
    ) => {
      gate.open();

      return untilTogether(
        root,
        other,
        postedText(root, /^Scan (complete|failed)/),
      );
    };

    it("opens the ask from the record's confirm line and answers describe through the port once", async () => {
      const { root, host, other, answers, gate } = await asking();

      expect(root.view.progress.at(-1)).toContain("Waiting for your answer");

      host.answerDescribe(true);
      await root.service.signal(50);

      expect(answers).toEqual([true]);
      expect(host.describeAsk()).not.toBeNull();

      await untilTogether(root, other, cleared(host));
      host.answerDescribe(true);
      await root.service.signal(50);

      expect(answers).toEqual([true]);
      expect(host.describeAsk()).toBeNull();
      expect(host.describeSkipped()).toBe(false);

      await finished(root, other, gate);
    });

    it("marks the describe phase skipped when the answered line says skip", async () => {
      const { root, host, other, answers, gate } = await asking();

      host.answerDescribe(false);
      await untilTogether(root, other, cleared(host));

      expect(answers).toEqual([false]);
      expect(host.describeAsk()).toBeNull();
      expect(host.describeSkipped()).toBe(true);

      await finished(root, other, gate);
    });

    it("answers a scan the command line started through the same port call", async () => {
      const { root, host, other, answers, gate } = await asking();

      expect(host.describeAsk()).not.toBeNull();

      host.answerDescribe(true);
      await untilTogether(root, other, cleared(host));

      expect(answers).toEqual([true]);
      expect(host.describeAsk()).toBeNull();

      await finished(root, other, gate);
    });

    it("posts an error when the port refuses the answer", async () => {
      const { root, host, other } = await asking();

      other.send("scan.stop", { repository: root.repository });
      await other.advance(1000);
      host.answerDescribe(true);
      await reaches(root, postedText(root, /^Error/));

      expect(posts(root).at(-1)?.input).toMatchObject({
        kind: "error",
        text: "Error: no scan is waiting for an answer",
      });
    });

    it("clears the ask when the scan is stopped while it is open", async () => {
      const { root, host, other } = await asking();

      other.send("scan.stop", { repository: root.repository });
      await untilTogether(root, other, cleared(host));

      expect(host.describeAsk()).toBeNull();
    });
  });

  describe("scan notifications", () => {
    const lifecycleOf = (root: Root) =>
      root.view.tray.posted
        .map((one) => one.input)
        .filter((input) => lifecycle.test(input.text));

    const gapped =
      (program: Program, line: string): Program =>
      (call) =>
        call.args[0] === "check"
          ? {
              started: true,
              status: 0,
              stdout: JSON.stringify({
                gaps: [{ code: "environment", suite: null, line }],
              }),
              stderr: "",
            }
          : program(call);

    const shownSeconds = (text: string | undefined) => {
      const [, minutes, seconds] = /(?:(\d+)m )?(\d+)s$/.exec(text ?? "") ?? [];

      return Number(minutes ?? 0) * 60 + Number(seconds);
    };

    const timed = async (
      seconds: number,
      describe: boolean,
      options: Pick<Begin, "withholdOpenRecords">,
    ) => {
      const gate = gated();
      const { root } = await begin(
        { alpha: { gate }, beta: {} },
        {
          describer: describerProgram(),
          ticks: { ...FRESH, describe },
          ...options,
        },
      );
      const other = startExternal(root, {
        describe: describe ? "stale" : false,
        sense: ["alpha", "beta"],
      });

      await untilTogether(root, other, postedText(root, /^Scan started/));
      await other.advance(seconds * 1000 - 500);
      gate.open();

      const complete = postedText(root, /^Scan complete/);

      for (let turn = 0; turn < 200 && complete() === undefined; turn += 1) {
        await other.advance(0);
        await root.service.signal(0);
      }

      await untilTogether(root, other, complete);

      return root;
    };

    it("posts Scan started naming the sensors, and Scan complete with its duration from the record", async () => {
      const root = await timed(192, true, { withholdOpenRecords: true });

      const [started, complete] = lifecycleOf(root);

      expect(started).toEqual({
        kind: "info",
        text: "Scan started - Alpha, Beta, describe",
      });
      expect(complete?.kind).toBe("done");
      expect(shownSeconds(complete?.text)).toBeGreaterThanOrEqual(192);
      expect(shownSeconds(complete?.text)).toBeLessThan(200);
      expect(complete?.text).toMatch(/^Scan complete - 3m \d+s$/);
    });

    it("reads seconds alone under a minute", async () => {
      const root = await timed(45, false, { withholdOpenRecords: true });

      const complete = lifecycleOf(root).at(-1);

      expect(complete?.kind).toBe("done");
      expect(complete?.text).toMatch(/^Scan complete - \d+s$/);
      expect(shownSeconds(complete?.text)).toBeGreaterThanOrEqual(45);
      expect(shownSeconds(complete?.text)).toBeLessThan(53);
    });

    it("posts the failure with its reason and no Scan complete", async () => {
      const rejects: Record<string, string> = {};
      const { root, host } = await begin(
        { alpha: {} },
        { rejects, withholdOpenRecords: true },
      );

      rejects["scan.start"] = "boom";
      host.run(null);
      await reaches(root, postedText(root, /^Scan failed/));

      expect(lifecycleOf(root).map((one) => one.text)).toEqual([
        "Scan failed - boom",
      ]);
    });

    it("posts a failed run that finished with exit 1 as Scan failed with the first failed entry", async () => {
      const gate = gated();
      const { programs } = sensorsOf({ alpha: { gate } });
      const { root } = await begin(
        { alpha: { gate } },
        {
          override: {
            "recognizer-sense-alpha": failingWith(
              programs["recognizer-sense-alpha"] as Program,
              "no coverage",
            ),
          },
          held: ["run"],
        },
      );

      root.delivery.discard("run");

      const other = startExternal(root, { sense: ["alpha"] });

      await untilTogether(root, other, postedText(root, /^Scan started/));
      gate.open();
      await untilTogether(root, other, postedText(root, /^Scan failed/));

      expect(lifecycleOf(root).at(-1)).toEqual({
        kind: "error",
        text: "Scan failed - alpha: no coverage",
        action: { label: "Show", run: expect.any(Function) },
      });
    });

    it("posts a warning for a gaps result and never Scan complete", async () => {
      const { programs } = sensorsOf({ alpha: {}, beta: {} });
      const { root, host } = await begin(
        { alpha: {}, beta: {} },
        {
          override: {
            "recognizer-sense-alpha": gapped(
              programs["recognizer-sense-alpha"] as Program,
              "coverage and pytest are not installed",
            ),
            "recognizer-sense-beta": gapped(
              programs["recognizer-sense-beta"] as Program,
              "cargo-llvm-cov is not installed",
            ),
          },
        },
      );

      host.run(null);
      await reaches(root, postedText(root, /^Scan refused/));

      expect(lifecycleOf(root).at(-1)).toEqual({
        kind: "warning",
        text: "Scan refused - 2 problems: coverage and pytest are not installed",
      });
      expect(
        lifecycleOf(root).some((one) => one.text.startsWith("Scan complete")),
      ).toBe(false);
    });

    it("posts a config gap as a problem, not a missing tool", async () => {
      const { programs } = sensorsOf({ alpha: {} });
      const { root, host } = await begin(
        { alpha: {} },
        {
          override: {
            "recognizer-sense-alpha": gapped(
              programs["recognizer-sense-alpha"] as Program,
              "no test suites are configured in .recognizer/config.yaml",
            ),
          },
        },
      );

      host.run(null);
      await reaches(root, postedText(root, /^Scan refused/));

      expect(lifecycleOf(root).at(-1)).toEqual({
        kind: "warning",
        text: "Scan refused - 1 problem: no test suites are configured in .recognizer/config.yaml",
      });
    });

    it("posts a refusal for the live marker as a warning", async () => {
      const gate = gated();
      const { root, host } = await begin(
        { alpha: { gate }, beta: {} },
        {
          polls: { activeMs: 3_600_000, idleMs: 3_600_000 },
          override: {
            env: () => ({
              started: true,
              status: 0,
              stdout: "Mon Jan  1 00:00:00 2099\n",
              stderr: "",
            }),
          },
        },
      );
      const other = startExternal(root, { describe: false, sense: ["alpha"] });

      await other.advance(300);
      host.run(null);
      await untilTogether(root, other, postedText(root, /^Scan refused/));

      expect(lifecycleOf(root).at(-1)).toEqual({
        kind: "warning",
        text: `Scan refused - a scan is already running on ${root.repository}`,
      });

      gate.open();
    });
  });

  describe("when the plan call is unavailable", () => {
    const GAP = {
      id: "crap",
      line: "crap needs coverage",
      needs: ["coverage"],
    };

    it("ends a gaps reply with the refusal wording and never starts the scan", async () => {
      const replies: Record<string, unknown> = {};
      const { root, host } = await begin({ alpha: {} }, { replies });
      const before = root.service.started.length;

      replies["scan.plan"] = { unavailable: { kind: "gaps", gaps: [GAP] } };
      host.run(null);
      await reaches(root, postedText(root, /^Scan refused/));

      const texts = root.view.tray.posted.map((one) => one.input.text);

      expect(texts.length).toBeGreaterThan(0);
      expect(texts).toContain("Scan refused - 1 problem: crap needs coverage");
      expect(root.service.started).toHaveLength(before);
      expect(texts.filter((text) => text.includes('{"kind"'))).toEqual([]);
    });

    it("ends a missing reply with the hint", async () => {
      const replies: Record<string, unknown> = {};
      const { root, host } = await begin({ alpha: {} }, { replies });

      replies["scan.plan"] = {
        unavailable: { kind: "missing", hint: "install recognizer" },
      };
      host.run(null);
      await reaches(root, postedText(root, /^Scan failed/));

      const texts = root.view.tray.posted.map((one) => one.input.text);

      expect(texts).toContain("Scan failed - install recognizer");
      expect(texts.filter((text) => text.includes('{"kind"'))).toEqual([]);
    });

    it("reports a plain plan error as before", async () => {
      const rejects: Record<string, string> = {};
      const { root, host } = await begin({ alpha: {} }, { rejects });

      rejects["scan.plan"] = "boom";
      host.run(null);
      await reaches(root, postedText(root, /boom/));

      expect(
        root.view.tray.posted.filter((one) =>
          /^Scan refused/.test(one.input.text),
        ),
      ).toEqual([]);
    });
  });

  it("settles once extraction has run even when no later phase line arrives", async () => {
    const { root, opened, host } = await begin({ alpha: {} });

    host.run(null, OPEN_RUN);
    await settledRun(root, opened);
    await reaches(root, () =>
      root.view.progress.at(-1) === null ? true : undefined,
    );

    expect(root.service.started[opened]).toMatchObject({ sense: [] });
    expect(root.view.explorer()).not.toBeNull();
    expect(host.running()).toBe(false);
    expect(root.view.progress.at(-1)).toBeNull();
  });

  it("joins the run this window has in flight instead of starting a second", async () => {
    const gate = gated();
    const { root, opened, host } = await begin({ alpha: { gate } });

    host.run(null);
    await reaches(root, () =>
      host.runState().started === "alpha" ? true : undefined,
    );
    host.run(null);
    await root.service.signal(100);
    gate.open();
    await settledRun(root, opened);

    expect(root.service.started.length - opened).toBe(1);
  });

  it("hands the port the planned run and prefixes its progress line with the mode", async () => {
    const gate = gated();
    const { root, opened, host } = await begin({ alpha: { gate } });
    const planned = await plannedFor(
      root,
      ["alpha"],
      "Rescan 1 file",
      "Rescanning 1 file…",
      false,
    );

    host.run(null, planned);
    await reaches(root, () =>
      host.runState().started === "alpha" ? true : undefined,
    );

    const shown = root.view.progress.filter((text) => text !== null);

    gate.open();
    await settledRun(root, opened);

    expect(root.service.started[opened]).toMatchObject({
      sense: ["alpha"],
    });
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.every((text) => text?.startsWith("Rescanning 1 file… "))).toBe(
      true,
    );
  });

  it("names a running plugin once when the planned heading also reads Running", async () => {
    const running = await planned(
      { before: [event({ event: "start", total: 1, unit: "suites" })] },
      "Running Alpha\u2026",
      (text) => text?.startsWith("Running Alpha\u2026 ") === true,
    );

    expect(running.length).toBeGreaterThan(0);
    expect(
      running.some((text) => text?.startsWith("Running Alpha\u2026 ")),
    ).toBe(true);
    expect(
      running.some((text) => (text?.split("Running Alpha").length ?? 0) > 2),
    ).toBe(false);
  });

  it("names a running plugin once when its live line reads the plugin name then a count", async () => {
    const running = await planned(
      { before: [event({ event: "start", total: 1, unit: "suites" })] },
      "Running Alpha\u2026",
      (text) => text === "Alpha: 0 of 1 suites",
    );

    expect(running).toContain("Alpha: 0 of 1 suites");
    expect(running.some((text) => text?.split("Alpha").length !== 2)).toBe(
      false,
    );
  });

  it("names a running plugin once when the live line's wording changes", async () => {
    const running = await planned(
      {
        before: [
          event({ event: "start", total: 9, unit: "widgets" }),
          event({ event: "progress", done: 2, total: 9, unit: "widgets" }),
        ],
      },
      "Running Alpha\u2026",
      (text) => text === "Alpha: 2 of 9 widgets",
    );

    expect(running).toContain("Alpha: 2 of 9 widgets");
    expect(running.some((text) => text?.split("Alpha").length !== 2)).toBe(
      false,
    );
  });
});

const blockedPosts = (root: Root) =>
  root.view.tray.posted.filter((one) => /exited non-zero/.test(one.input.text));

const GAP_LINE = "coverage and pytest are not installed";

const gapOf = (line: string) => ({
  code: "environment",
  suite: null,
  line,
});

describe("the preflight flow", () => {
  const gapped = (line: string) => [gapOf(line)];

  it("shows the checking card from Scan until the record arrives", async () => {
    const gate = gated();
    const { root, opened, host } = await begin({ alpha: { gate } });
    const hold = root.delivery.hold("run");
    const seen: boolean[] = [];

    try {
      host.run(null);
      await reaches(root, () =>
        root.service.started.length > opened ? true : undefined,
      );
      seen.push(host.runView?.().starting !== null);
      await root.service.signal(300);
      seen.push(host.runView?.().starting !== null);

      expect(seen).toEqual([true, true]);
    } finally {
      hold.release();
    }

    await reaches(root, () =>
      host.runView?.().starting === null ? true : undefined,
    );

    expect(host.runView?.().starting).toBeNull();
    expect(host.runView?.().run?.id).toEqual(expect.any(String));

    gate.open();
    await settledRun(root, opened);
  });

  it("scan start holds the wall time the scan began at while the clock moves on", async () => {
    const gate = gated();

    vi.useFakeTimers({ toFake: ["Date"] });

    const { root, opened, host } = await begin({ alpha: { gate } });
    const hold = root.delivery.hold("run");
    const seen: (number | undefined)[] = [];

    try {
      vi.setSystemTime(1_000_000);
      host.run(null);
      await reaches(root, () =>
        root.service.started.length > opened ? true : undefined,
      );
      await reaches(root, () =>
        host.runView?.().starting?.at === undefined ? undefined : true,
      );
      seen.push(host.runView?.().starting?.at);
      vi.setSystemTime(1_000_000 + 8 * 3_600_000);
      await root.service.signal(300);
      seen.push(host.runView?.().starting?.at);
    } finally {
      vi.useRealTimers();
      hold.release();
    }

    gate.open();
    await settledRun(root, opened);

    expect(seen.length).toBeGreaterThan(0);
    expect(seen[0]).toBe(1_000_000);
    expect(seen[1]).toBe(1_000_000);
  });

  it("shows the gaps of the refused run, with no blocked message", async () => {
    const { root, opened, host } = await begin({
      alpha: { gaps: gapped(GAP_LINE) },
    });

    host.run(null);
    await settledRun(root, opened);
    await reaches(root, () =>
      host.runView?.().run?.state === "refused" &&
      host.runView?.().starting === null
        ? true
        : undefined,
    );

    expect(host.runView?.().run?.state).toBe("refused");
    expect(host.runView?.().run?.gaps.map((gap) => gap.line)).toEqual([
      GAP_LINE,
    ]);
    expect(host.runView?.().starting).toBeNull();
    expect(root.view.messages).toEqual([]);
    expect(blockedPosts(root)).toEqual([]);
    expect(host.running()).toBe(false);
  });

  it("keeps a ticked sensor ticked through a refusal and a finished Scan, and both Scans include it", async () => {
    const refuse = { on: true };
    const { root, opened, host } = await begin({
      mut: {
        runsTests: true,
        suites: BOTH_SUITES,
        gaps: () => (refuse.on ? gapped(GAP_LINE) : []),
      },
      alpha: {},
    });

    host.setTicks({
      ...host.ticks(),
      armed: ["mut"],
      onlyView: false,
      suites: SUITE_TICKS,
    });
    await root.service.signal(10);
    host.run(null);
    await settledRun(root, opened);
    await root.service.signal(1500);

    expect(host.runView?.().run?.state).toBe("refused");
    expect(host.ticks().armed).toEqual(["mut"]);

    refuse.on = false;
    host.run(null);
    await settledRun(root, opened + 1);

    expect(root.service.started[opened + 1]?.sense).toContain("mut");
    expect(host.ticks().armed).toEqual(["mut"]);

    host.run(null);
    await settledRun(root, opened + 2);

    expect(root.service.started[opened + 2]?.sense).toContain("mut");
  });

  describe.each([
    { label: "C.R.A.P. only", ticked: ["crap"] },
    { label: "Mutation only", ticked: ["mut"] },
    { label: "C.R.A.P. and Mutation", ticked: ["crap", "mut"] },
    { label: "none", ticked: [] as string[] },
  ])("keeps the ticks as set after a Scan ends", ({ label, ticked }) => {
    it.each([{ end: "finished" }, { end: "stopped" }])(
      `with ${label} when it $end`,
      async ({ end }) => {
        const gate = gated();
        const { root, opened, host } = await begin({
          alpha: { gate },
          crap: { runsTests: true },
          mut: { runsTests: true },
        });

        host.setTicks({ ...host.ticks(), armed: ticked });
        await root.service.signal(10);

        expect(host.ticks().armed).toEqual(ticked);

        for (const name of ticked) {
          expect(root.ticksWritten.at(-1)?.ticked).toContain(name);
        }

        host.run(null);

        if (end === "stopped") {
          await reaches(root, () =>
            host.runState().started === "alpha" ? true : undefined,
          );
          expect(host.runState().running).toContain("alpha");
          host.stop();
        } else {
          gate.open();
        }

        await settledRun(root, opened);

        expect(host.ticks().armed).toEqual(ticked);
        expect(
          ((root.ticksWritten.at(-1)?.ticked as string[]) ?? []).filter(
            (name) => ["crap", "mut"].includes(name),
          ),
        ).toEqual(ticked);
      },
    );
  });

  it("restores a tests-running sensor tick from the stored list", async () => {
    const scripts: SensorsScript = { alpha: {}, crap: { runsTests: true } };
    const first = await begin(scripts);

    first.host.setTicks({
      ...first.host.ticks(),
      ticked: ["alpha"],
      armed: ["crap"],
    });
    await first.root.service.signal(10);

    const written = first.root.ticksWritten.at(-1);
    const second = await begin(scripts, {
      ticks: { ...FRESH, ...written, remembered: true },
    });

    await second.root.service.signal(100);

    expect(written?.ticked).toEqual(["alpha", "crap"]);
    expect(second.host.ticks().armed).toEqual(["crap"]);
    expect(second.host.ticks().ticked).toEqual(["alpha"]);
  });

  it("splits a stored list into plain, armed and unregistered names", async () => {
    const { root, host } = await begin(
      { alpha: {}, crap: { runsTests: true } },
      {
        ticks: {
          ...FRESH,
          ticked: ["alpha", "crap", "ghost"],
          remembered: true,
        },
      },
    );

    await root.service.signal(100);

    expect(host.ticks().ticked).toEqual(["alpha", "ghost"]);
    expect(host.ticks().armed).toEqual(["crap"]);
  });

  it("applies the fresh sensor results before the finished state shows", async () => {
    const gate = gated();
    const hold = new Gate();
    const { root, host } = await begin(
      { alpha: { gate } },
      { holds: { "results.read": hold } },
    );
    const explorer = root.view.explorer();
    const atUpdate: (string | null)[] = [];

    if (explorer === null) {
      throw new Error("no explorer after open");
    }

    const update = explorer.update.bind(explorer);

    explorer.update = (next) => {
      atUpdate.push(root.view.progress.at(-1) ?? null);
      update(next);
    };

    hold.hold();
    host.run(null);
    await reaches(root, () =>
      host.runState().started === "alpha" ? true : undefined,
    );
    gate.open();
    await reaches(root, () =>
      host.runView?.().run?.state === "finished" ? true : undefined,
    );

    expect(root.view.progress.at(-1) ?? null).not.toBeNull();
    expect(atUpdate).toEqual([]);

    hold.open();
    await reaches(root, () =>
      root.view.progress.at(-1) === null ? true : undefined,
    );

    expect(atUpdate.length).toBeGreaterThan(0);
    expect(atUpdate.every((label) => label !== null)).toBe(true);
  });

  it("shows the stopped card with no gaps when the user stops the scan", async () => {
    const gate = gated();
    const { root, opened, host } = await begin({ alpha: { gate } });
    const hold = root.delivery.hold("run");

    try {
      host.run(null);
      await reaches(root, () =>
        root.service.started.length > opened ? true : undefined,
      );

      expect(host.runView?.().starting).not.toBeNull();

      host.stop();
    } finally {
      hold.release();
    }

    await settledRun(root, opened);
    await reaches(root, () =>
      host.runView?.().run?.state === "stopped" ? true : undefined,
    );
    await reaches(root, () =>
      host.runView?.().starting === null ? true : undefined,
    );

    expect(host.runView?.().starting).toBeNull();
    expect(host.runView?.().run?.state).toBe("stopped");
    expect(host.runView?.().run?.gaps).toEqual([]);
  });

  it("shows only the running card, with no gaps, when a command-line scan follows a refused app attempt", async () => {
    const refuse = { on: true };
    const gate = gated();
    const { root, opened, host } = await begin({
      alpha: { gate, gaps: () => (refuse.on ? gapped(GAP_LINE) : []) },
    });

    host.run(null);
    await settledRun(root, opened);
    await root.service.signal(1500);

    const refusedId = host.runView?.().run?.id;

    expect(host.runView?.().run?.gaps.map((gap) => gap.line)).toEqual([
      GAP_LINE,
    ]);

    refuse.on = false;

    const other = startExternal(root, { describe: false, sense: ["alpha"] });

    await untilTogether(root, other, () =>
      host.runView?.().run?.state === "running" ? true : undefined,
    );

    expect(host.runView?.().run).toMatchObject({
      state: "running",
      gaps: [],
    });
    expect(host.runView?.().run?.id).not.toBe(refusedId);
    expect(host.external?.()).toBe(true);

    gate.open();
  });

  describe("an open whose delivery is held", () => {
    const cachedFiles = {
      ".recognizer/cache/scan.typescript.json": JSON.stringify(committedScan()),
    };

    const heldOpen = async (
      kind: "run" | "outcome",
      files: Record<string, string>,
      uncommitted = true,
    ) => {
      const { config, programs } = sensorsOf({ alpha: {} });
      const root = await inProcessAppRoot({
        config,
        programs,
        uncommitted,
        held: [kind],
        files: { ...sampleFiles(), ...files },
        ticks: FRESH,
      });

      await reaches(root, () =>
        root.service.started.length > 0 ? true : undefined,
      );
      await root.service.signal(1500);
      await Promise.resolve();
      root.delivery.hold(kind).release();
      await reaches(root, () =>
        root.view.explorers.length > 0 ? true : undefined,
      );
      await root.service.signal(1500);

      return root;
    };

    const ways = {
      "a gaps result": "run",
      "a refused run record": "outcome",
    } as const;

    for (const kind of Object.values(ways)) {
      it(`adopts the cached scan and blocks nothing when the open's ${kind} delivery is held`, async () => {
        const root = await heldOpen(kind, cachedFiles);

        expect(root.view.explorers.length).toBe(1);
        expect(root.view.messages).toEqual([]);
      });
    }

    it("opens an explorer and blocks nothing when nothing is cached, however the held delivery arrives", async () => {
      for (const kind of Object.values(ways)) {
        const root = await heldOpen(kind, {}, false);

        expect(root.view.explorers.length).toBe(1);
        expect(root.view.messages).toEqual([]);
      }
    });

    for (const [name, kind] of Object.entries(ways)) {
      it(`changes nothing for a refused scan with an explorer open and its delivery held for ${name}`, async () => {
        const { root, opened, host } = await begin({
          alpha: { gaps: gapped(GAP_LINE) },
        });
        const explorers = root.view.explorers.length;
        const loads = root.view.explorer()?.loads.length ?? 0;
        const hold = root.delivery.hold(kind as "run" | "outcome");

        try {
          host.run(null);
          await reaches(root, () =>
            root.service.started.length > opened ? true : undefined,
          );
          await root.service.signal(1500);
        } finally {
          hold.release();
        }

        await settledRun(root, opened);
        await root.service.signal(1500);

        expect(root.service.started.length).toBeGreaterThan(opened);
        expect(root.view.explorers.length).toBe(explorers);
        expect(root.view.explorer()?.loads.length).toBe(loads);
        expect(root.view.messages).toEqual([]);
        expect(blockedPosts(root)).toEqual([]);
      });
    }
  });
});

describe("the outcome comes from the run record", () => {
  const failures = (root: Root) =>
    root.view.tray.posted
      .map((one) => one.input.text)
      .filter((text) => text.startsWith("Scan failed"));

  it("posts the failure text, not the blocked detail, when the record holds no summary", async () => {
    const gate = gated();
    const mode: Mode = { scanner: "ok" };
    const { root } = await begin(
      { alpha: { gate } },
      { mode, withholdOpenRecords: true },
    );

    changeSource(root);
    mode.scanner = "bad-flag";

    const other = startExternal(root, { describe: false, sense: ["alpha"] });

    await untilTogether(root, other, postedText(root, /^Scan started/));
    gate.open();
    await untilTogether(root, other, postedText(root, /^Scan failed/));
    await root.service.signal(500);

    expect(failures(root)).toEqual([
      "Scan failed - scan: scanner-failed - exit 2: bad flag",
    ]);
    expect(root.view.messages).toEqual([]);
    expect(blockedPosts(root)).toEqual([]);
  });

  it("shows the same failure text for an app-started and a command-line scan that fail the same way", async () => {
    const viaCommandLine = async () => {
      const gate = gated();
      const mode: Mode = { scanner: "ok" };
      const { root } = await begin(
        { alpha: { gate } },
        { mode, withholdOpenRecords: true },
      );

      changeSource(root);
      mode.scanner = "bad-flag";

      const other = startExternal(root, { describe: false, sense: ["alpha"] });

      await untilTogether(root, other, postedText(root, /^Scan started/));
      gate.open();
      await untilTogether(root, other, postedText(root, /^Scan failed/));
      await root.service.signal(500);

      return root;
    };
    const viaWindow = async () => {
      const mode: Mode = { scanner: "bad-flag" };
      const { root, opened, host } = await begin(
        { alpha: {} },
        { mode, alignedWallClock: true, withholdOpenRecords: true },
      );

      host.run(null);
      await settledRun(root, opened);
      await reaches(root, postedText(root, /^Scan failed/));
      await root.service.signal(500);

      return root;
    };
    const other = await viaCommandLine();
    const own = await viaWindow();

    expect(failures(other)).toHaveLength(1);
    expect(failures(own)).toEqual(failures(other));
    expect(blockedPosts(own)).toEqual(blockedPosts(other));
  });

  it("shows only the record's text when a record exists and differing stderr is carried", async () => {
    const mode: Mode = { scanner: "bad-flag", stderr: "ignored noise\n" };
    const { root, opened, host } = await begin(
      { alpha: {} },
      { mode, alignedWallClock: true, withholdOpenRecords: true },
    );

    host.run(null);
    await settledRun(root, opened);
    await reaches(root, postedText(root, /^Scan failed/));
    await root.service.signal(500);

    expect(failures(root)).toHaveLength(1);
    expect(failures(root)[0]).toMatch(/^Scan failed - scan: /);
    expect(failures(root)[0]).toContain("ignored noise");
  });
});

const adoptions = () => {
  const entries: Record<string, unknown>[] = [];

  return {
    record: (command: string, args: Record<string, unknown>) => {
      if (command === "adopt_scan") {
        entries.push(args);
      }
    },
    count: () => entries.length,
  };
};

const blockedTexts = (root: Root) => root.view.messages.map((one) => one.text);

const beginOpen = (scripts: SensorsScript, options: Begin = {}) => {
  const { config, programs } = sensorsOf(scripts);
  const { mode = { scanner: "ok" }, override = {}, ...rest } = options;

  return inProcessAppRoot({
    config,
    programs: {
      ...programs,
      "recognizer-scan-typescript": scannerIn(mode),
      ...override,
    },
    files: sampleFiles(),
    ticks: FRESH,
    ...rest,
  });
};

describe("adopting once per scan", () => {
  it("adopts once when the active record arrives after the lines", async () => {
    const adopts = adoptions();
    const root = await beginOpen(
      { alpha: {} },
      { held: ["run", "outcome"], record: adopts.record },
    );

    await root.service.signal(2000);
    root.delivery.hold("run").release(activeRecord);
    await root.service.signal(500);
    root.delivery.hold("outcome").release();
    await reaches(root, () => root.view.explorer() ?? undefined);
    await root.service.signal(1000);

    expect(adopts.count()).toBe(1);
    expect(root.view.explorers).toHaveLength(1);
    expect(blockedTexts(root)).toEqual([]);
  });

  it("adopts once when a settled scan then opens from the cache", async () => {
    const adopts = adoptions();
    const root = await beginOpen(
      { alpha: {} },
      {
        record: adopts.record,
        files: {
          ...sampleFiles(),
          ".recognizer/cache/scan.typescript.json": JSON.stringify(
            committedScan(),
          ),
        },
      },
    );

    await reaches(root, () => root.view.explorer() ?? undefined);
    await root.service.signal(2000);

    expect(root.service.started.length).toBeGreaterThan(0);
    expect(adopts.count()).toBe(1);
    expect(blockedTexts(root).filter((one) => /no scan/.test(one))).toEqual([]);
  });

  it("adopts once and reports no error when the finished record lands while the finished scan is being adopted", async () => {
    const adopts = adoptions();
    const adopting = new Gate();
    const { root, opened, host } = await begin(
      { alpha: {} },
      {
        alignedWallClock: true,
        withholdOpenRecords: true,
        holds: { adopt_scan: adopting },
        record: adopts.record,
      },
    );
    const before = adopts.count();
    const record = root.delivery.hold("run");

    adopting.hold();

    try {
      host.run(null, OPEN_RUN);
      await reaches(root, () =>
        root.service.started.length > opened ? true : undefined,
      );
      await root.service.signal(2000);
      record.release();
      await root.service.signal(1000);

      expect(adopts.count() - before).toBe(0);
    } finally {
      adopting.open();
    }

    await settledRun(root, opened);
    await reaches(root, postedText(root, /^Scan complete/));
    await root.service.signal(1000);

    expect(adopts.count() - before).toBe(1);
    expect(blockedTexts(root)).toEqual([]);
    expect(root.view.tray.posted.map((one) => one.input.text)).toEqual([
      "Scan started",
      expect.stringMatching(/^Scan complete/),
    ]);
  });

  for (const status of ["failed", "finished"] as const) {
    it(`posts one failure when a ${status} result is followed by the failed record`, async () => {
      const adopts = adoptions();
      const { programs } = sensorsOf({ alpha: {} });
      const { root, opened, host } = await begin(
        { alpha: status === "finished" ? { fails: true } : {} },
        {
          alignedWallClock: true,
          held: ["run"],
          record: adopts.record,
          override:
            status === "failed"
              ? {
                  "recognizer-scan-typescript": failingWith(
                    typescriptScanner(),
                    "boom\n",
                  ),
                  "recognizer-sense-alpha": programs[
                    "recognizer-sense-alpha"
                  ] as Program,
                }
              : {},
        },
      );

      host.run(null);
      await settledRun(root, opened);
      await root.service.signal(500);
      root.delivery.hold("run").release();
      await reaches(root, postedText(root, /^Scan failed/));
      await root.service.signal(500);

      expect(
        root.view.tray.posted.filter((one) =>
          /^Scan failed/.test(one.input.text),
        ),
      ).toHaveLength(1);
      expect(blockedTexts(root).filter((one) => /adopt/.test(one))).toEqual([]);
    });
  }

  it("adopts again for the next scan", async () => {
    const adopts = adoptions();
    const { root, opened, host } = await begin(
      { alpha: {} },
      { record: adopts.record },
    );
    const before = adopts.count();

    host.run(null);
    await settledRun(root, opened);
    host.run(null);
    await settledRun(root, opened + 1);
    await reaches(root, () =>
      adopts.count() - before >= 2 ? true : undefined,
    );
    await root.service.signal(500);

    expect(root.service.started).toHaveLength(opened + 2);
    expect(adopts.count() - before).toBe(2);
    expect(blockedTexts(root)).toEqual([]);
  });
  it("retries a failed adopt on a later settle in the same scan", async () => {
    const adopts = adoptions();
    const root = await beginOpen(
      { alpha: {} },
      {
        alignedWallClock: true,
        held: ["run"],
        failFirst: ["adopt_scan"],
        record: adopts.record,
      },
    );

    await reaches(root, () =>
      blockedTexts(root).length > 0 ? true : undefined,
    );
    root.delivery.hold("run").release();
    await reaches(root, () => root.view.explorer() ?? undefined);
    await root.service.signal(1500);

    expect(root.view.explorers).toHaveLength(1);
    expect(adopts.count()).toBe(1);
    expect(blockedTexts(root)).toHaveLength(1);
    expect(blockedTexts(root)[0]).toMatch(/adopt_scan failed/);
  });
});

describe("a rejected adoption", () => {
  it("adopts once and surfaces one error when the adoption of a second scan is rejected", async () => {
    const adopts = adoptions();
    const failing: string[] = [];
    const gate = gated();
    const { root, host } = await begin(
      { alpha: { gate } },
      { alignedWallClock: true, failing, record: adopts.record },
    );
    const before = adopts.count();

    await root.service.signal(2000);
    failing.push("adopt_scan");

    const other = startExternal(root, { describe: false, sense: ["alpha"] });

    await untilTogether(root, other, () =>
      host.runState().started === "alpha" ? true : undefined,
    );
    gate.open();
    await untilTogether(root, other, () =>
      host.running() === false ? true : undefined,
    );
    await other.advance(2000);
    await reaches(root, postedText(root, /adopt_scan failed/));
    await root.service.signal(2000);

    expect(adopts.count() - before).toBe(0);
    expect(
      root.view.tray.posted.filter((one) =>
        /adopt_scan failed/.test(one.input.text),
      ),
    ).toHaveLength(1);

    failing.length = 0;
    gate.hold();

    const again = startExternal(root, { describe: false, sense: ["alpha"] });

    await untilTogether(root, again, () =>
      host.runState().started === "alpha" ? true : undefined,
    );
    gate.open();
    await untilTogether(root, again, () =>
      host.running() === false ? true : undefined,
    );
    await again.advance(2000);
    await root.service.signal(2000);

    expect(adopts.count() - before).toBe(1);
    expect(
      root.view.tray.posted.filter((one) =>
        /adopt_scan failed/.test(one.input.text),
      ),
    ).toHaveLength(1);
  });
});

describe("one fold of the run record", () => {
  const GAP_LINE = "coverage and pytest are not installed";

  const effects = (
    root: Root,
    adopts: ReturnType<typeof adoptions>,
    since: { posts: number; adopts: number },
    host: {
      runState(): { failures: Record<string, string> };
      running(): boolean;
    },
  ) => ({
    loads: root.view.explorer()?.loads.length,
    adopts: adopts.count() - since.adopts,
    posted: root.view.tray.posted.slice(since.posts).map((one) => ({
      kind: one.input.kind,
      text: one.input.text.replace(/^(Scan complete - ).+$/, "$1<duration>"),
      action: one.input.action?.label,
    })),
    failures: host.runState().failures,
    progress: root.view.progress.at(-1) ?? null,
    running: host.running(),
  });

  type Scenario = {
    scripts: (gate: Gate) => SensorsScript;
    options: Begin;
    commandLine: Record<string, unknown>;
    endsWith: RegExp | null;
  };

  const STOPPED: Scenario = {
    scripts: (gate) => ({ alpha: { gate } }),
    options: {},
    commandLine: { describe: false, sense: ["structure", "alpha"] },
    endsWith: null,
  };

  const SCENARIOS: Record<string, Scenario> = {
    "a stopped run": STOPPED,
    "a finished run with a failed second sensor": {
      scripts: (gate) => ({ alpha: { gate }, beta: { fails: true } }),
      options: {},
      commandLine: { describe: false, sense: ["structure", "alpha", "beta"] },
      endsWith: /^Scan failed/,
    },
    "a run with a describe phase": {
      scripts: (gate) => ({ alpha: { gate } }),
      options: {
        describer: describerProgram(),
        ticks: { ...FRESH, describe: true },
      },
      commandLine: {
        describe: "stale",
        sense: ["structure", "alpha"],
      },
      endsWith: /^Describe wrote/,
    },
  };

  const folded =
    (
      scenario: Scenario,
      root: Root,
      adopts: ReturnType<typeof adoptions>,
      since: { posts: number; adopts: number },
      host: { running(): boolean },
    ) =>
    () =>
      host.running() === false &&
      root.view.progress.at(-1) === null &&
      adopts.count() > since.adopts &&
      (scenario.endsWith === null ||
        postedText(root, scenario.endsWith)() !== undefined)
        ? true
        : undefined;

  const open = async (scenario: Scenario) => {
    const adopts = adoptions();
    const gate = gated();
    const made = await begin(scenario.scripts(gate), {
      ...scenario.options,
      record: adopts.record,
      alignedWallClock: true,
    });

    await reaches(made.root, postedText(made.root, /^Scan complete/));
    await made.root.service.signal(2000);

    return {
      ...made,
      gate,
      adopts,
      since: {
        posts: made.root.view.tray.posted.length,
        adopts: adopts.count(),
      },
    };
  };

  async function viaWindow(scenario: Scenario) {
    const { root, opened, host, adopts, since, gate } = await open(scenario);

    host.run(null);

    await reaches(root, () =>
      host.runState().started === "alpha" ? true : undefined,
    );

    if (scenario.endsWith === null) {
      host.stop();
    } else {
      gate.open();
    }

    await settledRun(root, opened);
    await reaches(root, folded(scenario, root, adopts, since, host));
    await root.service.signal(2000);

    return effects(root, adopts, since, host);
  }

  async function viaCommandLine(scenario: Scenario) {
    const { root, host, adopts, since, gate } = await open(scenario);

    const other = startExternal(root, scenario.commandLine);

    await untilTogether(root, other, () =>
      host.runState().started === "alpha" ? true : undefined,
    );

    if (scenario.endsWith === null) {
      other.send("scan.stop", { repository: root.repository });
    } else {
      gate.open();
    }

    await untilTogether(root, other, () =>
      host.running() === false ? true : undefined,
    );
    await untilTogether(
      root,
      other,
      folded(scenario, root, adopts, since, host),
    );
    await other.advance(2000);
    await root.service.signal(2000);

    return effects(root, adopts, since, host);
  }

  it.each(Object.keys(SCENARIOS))(
    "gives an app-started and a command-line scan the same effects: %s",
    async (name) => {
      const scenario = SCENARIOS[name] as Scenario;
      const own = await viaWindow(scenario);

      disposeRoots();

      const other = await viaCommandLine(scenario);

      expect(own.progress).toBeNull();
      expect(other.progress).toBeNull();
      expect(own.running).toBe(false);
      expect(own.posted.length).toBeGreaterThan(0);
      expect(own.adopts).toBe(1);
      expect(other).toEqual(own);
    },
  );

  it("posts a command-missing result with no record once", async () => {
    const mode: Mode = { scanner: "ok" };
    const { root, host } = await begin(
      { alpha: {} },
      { mode, alignedWallClock: true },
    );

    mode.scanner = "missing";
    host.run(null);
    await reaches(root, postedText(root, /^Scan refused/));
    await reaches(root, () => (host.running() ? undefined : true));
    await root.service.signal(2000);

    expect(
      root.view.tray.posted
        .map((one) => one.input.text)
        .filter((one) => /^Scan (failed|refused)/.test(one)),
    ).toEqual([
      "Scan refused - 1 problem: no installed scanner reads this repository's files",
    ]);
  });

  it("posts the refusal of a command-line scan once", async () => {
    const mode: Mode = { scanner: "ok" };
    const { root } = await begin(
      { alpha: {} },
      { mode, alignedWallClock: true },
    );

    mode.scanner = "missing";

    const other = startExternal(root, { describe: false, sense: ["alpha"] });

    await untilTogether(root, other, postedText(root, /^Scan refused/));
    await root.service.signal(2000);

    expect(
      root.view.tray.posted
        .map((one) => one.input.text)
        .filter((one) => /^Scan (started|failed|refused)/.test(one)),
    ).toEqual([
      "Scan refused - 1 problem: no installed scanner reads this repository's files",
    ]);
  });

  it("posts one Scan failed for a failed result with a failed record", async () => {
    const { root, opened, host } = await begin(
      { alpha: { fails: true } },
      { alignedWallClock: true },
    );
    const record = root.delivery.hold("run");

    try {
      host.run(null);
      await settledRun(root, opened);
      await root.service.signal(500);
    } finally {
      record.release();
    }

    await reaches(root, postedText(root, /^Scan failed/));
    await root.service.signal(1000);

    expect(
      root.view.tray.posted
        .map((one) => one.input)
        .filter((one) => /^Scan failed/.test(one.text)),
    ).toEqual([
      {
        kind: "error",
        text: expect.stringMatching(/^Scan failed - alpha: /),
        action: { label: "Show", run: expect.any(Function) },
      },
    ]);
  });

  it("posts the refusal once whether Rust refused it or the record did", async () => {
    const gaps = [{ code: "environment", suite: null, line: GAP_LINE }];
    const text = `Scan refused - 1 problem: ${GAP_LINE}`;

    for (const holding of ["run", "outcome"] as const) {
      const { root, opened, host } = await begin(
        { alpha: { gaps } },
        { alignedWallClock: true },
      );
      const held = root.delivery.hold(holding);

      try {
        host.run(null);
        await reaches(root, () =>
          root.service.started.length > opened ? true : undefined,
        );
        await root.service.signal(1000);
      } finally {
        held.release();
      }

      await settledRun(root, opened);
      await root.service.signal(1000);

      expect(
        root.view.tray.posted
          .map((one) => one.input)
          .filter((one) => /^Scan refused/.test(one.text)),
      ).toEqual([{ kind: "warning", text }]);
    }
  });
});

describe("replaying a previous finished run at open", () => {
  const positions = ["before", "after-run", "after-open"] as const;

  async function replayRoot(options: Begin = {}) {
    const adopts = adoptions();
    const root = await beginOpen(
      { alpha: {} },
      {
        folderKnown: false,
        alignedWallClock: true,
        ...options,
        record: adopts.record,
      },
    );

    return { root, adopts };
  }

  async function finishPrevious(root: Root) {
    const other = startExternal(root, { describe: false, sense: ["alpha"] });

    await other.until(() => other.lines.find((line) => "outcome" in line));

    return other;
  }

  const explorerOf = (root: Root) => () => root.view.explorer() ?? undefined;

  it("does not announce a refused record that was already on disk at open", async () => {
    const earlier = JSON.stringify({
      version: 6,
      run_id: "3b1f8c52-6d0e-4a57-9a3e-0c5d7e1f2a40",
      pid: 4242,
      pgid: 4242,
      started_at: new Date(Date.now() - 3_600_000).toISOString(),
      started_by: "cli",
      repository: "/app-root-repository",
      sensors: [],
      describe: false,
      suites: {},
      phase: "refused",
      ended_at: new Date(Date.now() - 3_599_000).toISOString(),
      exit: 4,
      gaps: [
        {
          id: "scanners:none-claims-files",
          line: "no installed scanner reads this repository's files",
          needs: [],
        },
      ],
      failure: null,
      commit: "abc1234",
      ran: [],
      languages: null,
    });
    const { root } = await replayRoot({
      alignedWallClock: false,
      files: { ".recognizer/cache/scan-running.json": earlier },
    });

    root.assignFolder();
    await reaches(root, explorerOf(root));
    await root.service.signal(1500);

    expect(root.view.explorer()).toBeDefined();
    expect(
      root.view.tray.posted
        .map((one) => one.input.text)
        .filter((one) => /^Scan refused/.test(one)),
    ).toEqual([]);
  });

  for (const when of positions) {
    it(`adopts once when the replay lands ${when} the open scan (record only)`, async () => {
      const { root, adopts } = await replayRoot({ held: ["run"] });

      await finishPrevious(root);

      root.assignFolder();

      if (when === "before") {
        root.delivery.hold("run").release();
      }

      await reaches(root, explorerOf(root));
      await root.service.signal(1500);

      if (when === "after-run") {
        root.delivery.hold("run").release(endedRecord);
        await root.service.signal(1500);
      }

      if (when === "after-open") {
        await root.service.signal(1500);
        root.delivery.hold("run").release(endedRecord);
        await root.service.signal(1500);
      }

      expect(root.service.started.length).toBeGreaterThan(0);
      await reaches(
        root,
        () => root.view.explorer()?.host.runView?.().adoptedAtOpen ?? undefined,
      );
      expect(adopts.count()).toBe(1);
      expect(blockedTexts(root)).toEqual([]);
      expect(root.view.explorers).toHaveLength(1);
    });
  }

  async function duringOpenScan() {
    const order: string[] = [];
    const gate = new Gate();
    const adopts = adoptions();
    const root = await beginOpen(
      { alpha: {}, structure: {} },
      {
        override: { "recognizer-scan-typescript": typescriptScanner({ gate }) },
        folderKnown: false,
        alignedWallClock: true,
        held: ["run"],
        record: (command, args) => {
          adopts.record(command, args);

          if (command === "adopt_scan") {
            order.push("adopt");
          }
        },
      },
    );

    await finishPrevious(root);
    gate.hold();
    root.assignFolder();
    await reaches(root, () =>
      root.service.started.length > 0 ? true : undefined,
    );
    await root.service.signal(500);
    order.push("released");
    root.delivery.hold("run").release();
    await root.service.signal(500);
    gate.open();
    await reaches(root, explorerOf(root));
    await root.service.signal(1500);

    return { root, adopts, order };
  }

  it(
    "adopts once when the replay lands during the open scan (record only)",
    async () => {
      for (let round = 0; round < 20; round += 1) {
        const { root, adopts } = await duringOpenScan();

        expect(adopts.count()).toBe(1);
        expect(blockedTexts(root)).toEqual([]);
        expect(root.view.explorers).toHaveLength(1);

        disposeRoots();
      }
    },
    scaledTimeout(60_000),
  );

  it("adopts from the own run, not at the replay", async () => {
    const { order } = await duringOpenScan();

    expect(order.filter((one) => one === "adopt")).toHaveLength(1);
    expect(order.indexOf("adopt")).toBeLessThan(order.indexOf("released"));
  });

  it("keeps the own run when a previous finished record lands after the own record", async () => {
    const { root, adopts } = await replayRoot({ held: ["run"] });

    await finishPrevious(root);
    root.assignFolder();
    await reaches(root, explorerOf(root));
    await root.service.signal(2000);
    root.delivery.hold("run").release(endedRecord);
    await root.service.signal(1500);

    expect(root.service.started.length).toBeGreaterThan(0);
    expect(adopts.count()).toBe(1);
    expect(root.view.explorers).toHaveLength(1);
  });

  describe("the own start boundary", () => {
    async function deliver(behind: number) {
      const { root, adopts } = await replayRoot({ held: ["run"] });

      await finishPrevious(root);

      if (behind > 0) {
        await root.service.signal(behind);
      }

      root.assignFolder();
      await reaches(root, explorerOf(root));
      await root.service.signal(1500);
      root.delivery.hold("run").release(endedRecord);
      await root.service.signal(1500);

      return { adopts: adopts.count() };
    }

    it("counts a finished record that started at the scan start as own", async () => {
      const { adopts } = await deliver(0);

      expect(adopts).toBe(1);
    });

    it("ignores a finished record that started 1 ms before the scan start", async () => {
      const { adopts } = await deliver(1);

      expect(adopts).toBe(1);
    });
  });

  it("keeps the record of a previous finished run while no scan is busy", async () => {
    const { root } = await replayRoot({ held: ["run"] });

    await finishPrevious(root);
    root.assignFolder();
    await reaches(root, explorerOf(root));
    await root.service.signal(1500);
    root.delivery.hold("run").release(endedRecord);
    await reaches(root, () =>
      root.view.explorer()?.host.runView?.().adoptedAtOpen != null
        ? true
        : undefined,
    );

    const view = root.view.explorer()?.host.runView?.();

    expect(view?.adoptedAtOpen).not.toBeNull();
    expect(view?.run?.id).toBeDefined();
  });

  it("shows the progress of an external run that started before the window's scan clock", async () => {
    const gate = gated();
    const { root, host } = await begin({ alpha: { gate } });
    const other = startExternal(root, { describe: false, sense: ["alpha"] });

    await untilTogether(root, other, () =>
      host.runState().started === "alpha" ? true : undefined,
    );

    expect(host.external?.()).toBe(true);
    expect(host.runView?.().progress.extract).not.toBe("run");

    gate.open();
    await untilTogether(root, other, () =>
      host.running() === false ? true : undefined,
    );
  });
});

describe("createRescanner", () => {
  describe("a scan another process started", () => {
    const outside = async (
      script: SensorsScript = { alpha: { gate: undefined }, mut: {} },
      options: Begin = {},
    ) => {
      const gate = gated();
      const scripts: SensorsScript = {};

      for (const [name, one] of Object.entries(script)) {
        scripts[name] = { ...one, gate: one.gate ?? gate };
      }

      const made = await begin(scripts, options);
      const other = startExternal(made.root, {
        describe: false,
        sense: Object.keys(scripts),
      });

      await untilTogether(made.root, other, () =>
        made.host.external?.() === true ? true : undefined,
      );

      return { ...made, other, gate };
    };

    const ended = async (
      made: Awaited<ReturnType<typeof outside>>,
      finish: () => void,
    ) => {
      finish();
      await untilTogether(made.root, made.other, () =>
        made.host.running() === false ? true : undefined,
      );
    };

    it("shows the scan's rows and progress under the command-line heading", async () => {
      const made = await outside();
      const { root, host, other, gate } = made;

      expect(root.service.started.length).toBe(made.opened);
      expect(host.running()).toBe(true);
      expect(host.external?.()).toBe(true);
      expect(host.runState().running.length).toBeGreaterThan(0);
      expect(host.runState().running).toContain("alpha");
      expect(host.runView?.().run?.id).toEqual(expect.any(String));
      expect(host.runView?.().run?.state).toBe("running");

      await ended(made, () => gate.open());
      await other.close();
    });

    it("clears the running line and the running state when the snapshot reports the run stopped", async () => {
      const made = await outside();
      const { root, host, other } = made;

      await reaches(root, () =>
        root.view.progress.at(-1) !== null ? true : undefined,
      );

      expect(host.running()).toBe(true);
      expect(root.view.progress.at(-1)).not.toBeNull();

      other.send("scan.stop", { repository: root.repository });
      await untilTogether(root, other, () =>
        host.running() === false ? true : undefined,
      );
      await reaches(root, () =>
        root.view.progress.at(-1) === null ? true : undefined,
      );

      expect(root.view.progress.at(-1)).toBeNull();
      expect(host.running()).toBe(false);
    });

    const ends = {
      finished: async (made: Awaited<ReturnType<typeof outside>>) =>
        ended(made, () => made.gate.open()),
      stopped: async (made: Awaited<ReturnType<typeof outside>>) =>
        ended(made, () =>
          made.other.send("scan.stop", { repository: made.root.repository }),
        ),
    };

    for (const ending of ["finished", "stopped"] as const) {
      it(`clears the running line and the running state when the snapshot reports the run ${ending}`, async () => {
        const made = await outside();

        await reaches(made.root, () =>
          made.root.view.progress.at(-1) !== null ? true : undefined,
        );

        expect(made.host.running()).toBe(true);
        expect(made.root.view.progress.at(-1)).not.toBeNull();

        await ends[ending](made);
        await reaches(made.root, () =>
          made.root.view.progress.at(-1) === null ? true : undefined,
        );

        expect(made.root.view.progress.at(-1)).toBeNull();
        expect(made.host.running()).toBe(false);
      });
    }

    it("clears the running line and the running state when the snapshot reports the run failed", async () => {
      const gate = gated();
      const { root, host } = await begin({
        alpha: { gate, fails: true },
      });
      const other = startExternal(root, { describe: false, sense: ["alpha"] });

      await untilTogether(root, other, () =>
        host.external?.() === true ? true : undefined,
      );

      await reaches(root, () =>
        root.view.progress.at(-1) !== null ? true : undefined,
      );

      expect(host.running()).toBe(true);
      expect(root.view.progress.at(-1)).not.toBeNull();

      gate.open();
      await untilTogether(root, other, () =>
        host.running() === false ? true : undefined,
      );
      await reaches(root, () =>
        root.view.progress.at(-1) === null ? true : undefined,
      );

      expect(root.view.progress.at(-1)).toBeNull();
      expect(host.running()).toBe(false);
    });

    it("clears the running line and the running state when the snapshot reports the run refused", async () => {
      const { root, host } = await begin({
        alpha: {
          gaps: [{ code: "x", suite: null, line: "missing" }],
        },
      });
      const other = startExternal(root, { describe: false, sense: ["alpha"] });

      await untilTogether(root, other, () =>
        host.runView?.().run?.state === "refused" ? true : undefined,
      );

      expect(host.runView?.().run?.gaps).toHaveLength(1);
      expect(host.running()).toBe(false);
      expect(root.view.progress.at(-1)).toBeNull();
    });

    const failingAlpha = (gate: Gate, before?: string[]) => {
      const { config, programs } = sensorsOf({ alpha: { before, gate } });

      return {
        config,
        programs,
        override: {
          "recognizer-sense-alpha": failingWith(
            programs["recognizer-sense-alpha"] as Program,
            "boom",
          ),
        },
      };
    };

    it("takes no side-effecting branch for its lines", async () => {
      const gate = gated();
      const { override } = failingAlpha(gate);
      const { root, host, opened } = await begin({ alpha: {} }, { override });
      const other = startExternal(root, { describe: false, sense: ["alpha"] });

      await untilTogether(root, other, () =>
        host.runState().started === "alpha" ? true : undefined,
      );
      gate.open();
      await untilTogether(root, other, postedText(root, /^alpha failed: boom/));

      expect(root.service.started.length).toBe(opened);
      expect(posts(root).map((one) => one.input.text)).toEqual([
        "alpha failed: boom",
      ]);
      expect(root.view.explorer()?.described).toBe(0);
      expect(Object.keys(host.runState().failures)).toEqual(["alpha"]);
      expect(host.runState().failures.alpha).toContain("boom");
    });

    it("reads_no_scan_stream_line_for_a_sensor", async () => {
      const diagnosis = event({
        event: "diagnosis",
        code: "no-coverage",
        text: "no report",
      });
      const gate = gated();
      const { override } = failingAlpha(gate, [
        event({ event: "start", total: 2, unit: "functions" }),
        diagnosis,
      ]);
      const { root, host } = await begin({ alpha: {} }, { override });
      const other = startExternal(root, { describe: false, sense: ["alpha"] });

      await untilTogether(root, other, () =>
        host.runState().started === "alpha" ? true : undefined,
      );
      gate.open();
      await untilTogether(root, other, postedText(root, /^alpha failed/));

      expect(posts(root).map((one) => one.input.text)).toEqual([
        "alpha failed: no report",
      ]);
      expect(host.runState().failures).toEqual({ alpha: "no report" });
      expect(host.runState().diagnoses).toMatchObject({
        alpha: { code: "no-coverage" },
      });
    });

    it("starting_a_run_goes_through_core_and_a_lock_refusal_with_no_active_run_is_not_external", async () => {
      const starts: unknown[] = [];
      const gate = gated();
      const { root, host } = await begin(
        { alpha: { gate }, beta: {} },
        {
          override: {
            env: () => ({
              started: true,
              status: 0,
              stdout: "Mon Jan  1 00:00:00 2099\n",
              stderr: "",
            }),
          },
          record: (command, args) => {
            if (command === "core_call" && args.op === "scan.start") {
              starts.push(args);
            }
          },
        },
      );
      const other = startExternal(root, { describe: false, sense: ["alpha"] });

      await other.until(() => other.lines.find((line) => "ok" in line));

      const before = starts.length;

      void host.run(null);

      while (starts.length === before) {
        await root.service.signal(0);
      }

      await untilTogether(root, other, postedText(root, /^Scan refused/));

      expect(starts.length - before).toBe(1);
      expect(postedText(root, /^Scan refused/)()?.text).toBe(
        `Scan refused - a scan is already running on ${root.repository}`,
      );

      expect(
        root.view.tray.posted.filter((one) =>
          /^Scan refused/.test(one.input.text),
        ),
      ).toHaveLength(1);
      expect(blockedPosts(root)).toEqual([]);

      expect(host.running()).toBe(false);
      expect(host.external?.()).toBe(false);

      gate.open();
    });

    it("leaves Running and reloads the results once when the marker goes", async () => {
      const made = await outside();
      const { root, host, gate } = made;
      const loads = root.view.explorer()?.loads.length ?? 0;

      expect(host.running()).toBe(true);

      await ended(made, () => gate.open());
      await reaches(root, () =>
        (root.view.explorer()?.loads.length ?? 0) > loads &&
        root.view.progress.at(-1) === null
          ? true
          : undefined,
      );
      await root.service.signal(1500);

      expect(host.running()).toBe(false);
      expect(host.runState().running).toEqual([]);
      expect((root.view.explorer()?.loads.length ?? 0) - loads).toBe(1);
      expect(root.view.progress.at(-1)).toBeNull();
    });

    it("ignores a repeated announcement of the same scan", async () => {
      const made = await outside();
      const { root, host, other, gate } = made;

      await untilTogether(root, other, () =>
        host.progressText()?.startsWith("Alpha") ? true : undefined,
      );

      const before = host.progressText();

      expect(before).not.toBeNull();

      await other.advance(1000);
      await root.service.signal(1000);

      expect(host.progressText()).toEqual(before);

      await ended(made, () => gate.open());
    });

    it("gives a pre-phase failure none of an earlier run's progress", async () => {
      const { root, opened, host } = await begin(
        { alpha: {} },
        { alignedWallClock: true },
      );

      host.run(null);
      await settledRun(root, opened);
      await reaches(root, () =>
        host.runView?.().run?.state === "finished" &&
        host.runView?.().progress.extract !== "pending"
          ? true
          : undefined,
      );

      expect(host.runView?.().progress.extract).not.toBe("pending");

      const earlier = host.runView?.().run?.id;
      const other = startExternal(root, { sense: ["nosuch"] });

      await untilTogether(root, other, () =>
        host.runView?.().run?.id !== earlier &&
        host.runView?.().run?.state === "failed"
          ? true
          : undefined,
      );

      const view = host.runView?.();

      expect(view?.run?.id).not.toBe(earlier);
      expect(view?.progress.extract).toBe("pending");
    });

    describe("a command-line scan that ended before the app read it", () => {
      const record = (
        root: Root,
        phase: "finished" | "failed",
        runId: string,
        endedAfterMs = 0,
      ) => {
        const at = root.io.timers.now();
        const failed = phase === "failed";

        return JSON.stringify({
          version: 6,
          run_id: runId,
          pid: 4242,
          pgid: 4242,
          started_at: new Date(at).toISOString(),
          started_by: "cli",
          repository: root.repository,
          sensors: failed ? [] : ["alpha"],
          describe: false,
          suites: {},
          phase,
          ended_at: new Date(at + endedAfterMs).toISOString(),
          exit: failed ? 2 : 0,
          gaps: [],
          failure: failed
            ? {
                sensor: "scan",
                suite: null,
                code: null,
                reason: "config.yaml: line 3: bad indentation",
              }
            : null,
          commit: "abc1234",
          ran: failed ? null : ["sense"],
          languages: null,
        });
      };

      const write = async (root: Root, text: string, outcomesAfter = 0) => {
        root.io.files.writeFile(
          `${root.repository}/.recognizer/cache/scan-running.json`,
          text,
        );
        await root.service.signal(3000);

        if (outcomesAfter > 0) {
          await reaches(root, () =>
            outcomes(root).length >= outcomesAfter ? true : undefined,
          );
        }

        await root.service.signal(3000);
      };

      const outcomes = (root: Root) =>
        root.view.tray.posted
          .map((one) => one.input.text)
          .filter((text) => /^Scan (complete|failed)/.test(text));

      const beginAfterOpenEnd = async () => {
        const { root } = await begin({ alpha: {} }, { alignedWallClock: true });

        await untilHolds(root.service, () =>
          outcomes(root).length === 1 ? true : undefined,
        );

        return root;
      };

      const lifecycle = (root: Root) =>
        root.view.tray.posted.filter((one) =>
          /^Scan (started|complete|failed)/.test(one.input.text),
        );

      for (const phase of ["finished", "failed"] as const) {
        it(`announces a second command-line scan that ended before the app read it (${phase})`, async () => {
          const root = await beginAfterOpenEnd();

          const before = lifecycle(root).length;

          await write(root, record(root, phase, "run-first"), 2);

          expect(outcomes(root)).toHaveLength(2);

          await write(root, record(root, phase, "run-second"), 3);

          expect(outcomes(root)).toHaveLength(3);
          expect(outcomes(root)[2]).toMatch(
            phase === "finished"
              ? /^Scan complete - /
              : /^Scan failed - scan: /,
          );
          expect(lifecycle(root).length - before).toBe(4);

          await write(root, record(root, phase, "run-second", 5000));

          expect(outcomes(root)).toHaveLength(3);
        });

        it(`ignores an earlier command-line scan's end delivered again after a later one ended (${phase})`, async () => {
          const root = await beginAfterOpenEnd();

          const before = lifecycle(root).length;

          await write(root, record(root, phase, "run-first"), 2);
          await write(root, record(root, phase, "run-second"), 3);
          await write(root, record(root, phase, "run-first", 5000));

          expect(outcomes(root)).toHaveLength(3);
          expect(lifecycle(root).length - before).toBe(4);
        });
      }

      it("announces the end of the scan the window opened with once, however late its record is read", async () => {
        const { root } = await begin({ alpha: {} }, { alignedWallClock: true });

        await untilHolds(root.service, () =>
          outcomes(root).length === 1 ? true : undefined,
        );

        await root.service.signal(3000);
        await root.service.signal(3000);

        expect(outcomes(root)).toHaveLength(1);
      });
    });

    it("stops through the port once for a command-line run", async () => {
      const stops: unknown[] = [];
      const gate = gated();
      const { root, host } = await begin(
        { alpha: { gate } },
        {
          record: (command, args) => {
            if (command === "core_call" && args.op === "scan.stop") {
              stops.push(args);
            }
          },
        },
      );
      const other = startExternal(root, { describe: false, sense: ["alpha"] });

      await untilTogether(root, other, () =>
        host.external?.() === true ? true : undefined,
      );

      expect(stops).toEqual([]);

      void host.stop();
      await root.service.signal(500);

      expect(stops).toHaveLength(1);

      gate.open();
    });
  });
});

describe("createRescanner", () => {
  describe("the lifecycle messages of a scan", () => {
    const failed = (root: Root) =>
      root.view.tray.posted.filter((one) =>
        one.input.text.startsWith("Scan failed"),
      );

    it("calls blocked without the posted flag when settling the cache throws", async () => {
      const rejects: Record<string, string> = {};
      const { root, opened, host } = await begin({ alpha: {} }, { rejects });

      rejects["structure.read"] = "sense broke";
      host.run(null);
      await settledRun(root, opened);
      await root.service.signal(1500);

      expect(blockedPosts(root).map((one) => one.input.text)).toEqual([
        expect.stringContaining("sense broke"),
      ]);
    });

    it("posts a command-missing result with no record once", async () => {
      const replies: Record<string, unknown> = {};
      const { root, host } = await begin({ alpha: {} }, { replies });

      replies["scan.start"] = {
        unavailable: { kind: "missing", hint: "install it" },
      };
      host.run(null);

      await reaches(root, postedText(root, /^Scan failed - install it/));
      await root.service.signal(500);

      expect(failed(root).map((one) => one.input.text)).toEqual([
        "Scan failed - install it",
      ]);
      expect(blockedPosts(root)).toEqual([]);
    });

    it("posts one Scan failed for a failed result with a failed record", async () => {
      const { programs } = sensorsOf({ alpha: {} });
      const { root, opened, host } = await begin(
        { alpha: {} },
        {
          alignedWallClock: true,
          override: {
            "recognizer-sense-alpha": failingWith(
              programs["recognizer-sense-alpha"] as Program,
              "boom",
            ),
          },
        },
      );
      const delivery = root.delivery.hold("run");

      try {
        host.run(null);
        await reaches(root, () =>
          root.service.started.length > opened ? true : undefined,
        );
        await root.service.signal(1500);
      } finally {
        delivery.release();
      }

      await settledRun(root, opened);
      await reaches(root, postedText(root, /^Scan failed/));
      await root.service.signal(500);

      expect(failed(root).map((one) => one.input)).toEqual([
        {
          kind: "error",
          text: "Scan failed - alpha: boom",
          action: { label: "Show", run: expect.any(Function) },
        },
      ]);
    });

    it("withdraws the extract message whose reason the whole scan failure carries", async () => {
      const { root, opened, host } = await begin(
        { alpha: {} },
        {
          alignedWallClock: true,
          override: {
            "recognizer-scan-typescript": failingWith(
              typescriptScanner(),
              "boom\n",
            ),
          },
        },
      );

      host.run(null);
      await settledRun(root, opened);
      await reaches(root, postedText(root, /^Scan failed/));
      await reaches(root, () =>
        root.view.tray.removed.length > 0 ? true : undefined,
      );
      await root.service.signal(500);

      expect(
        root.view.tray.posted.filter((one) =>
          /^typescript failed/.test(one.input.text),
        ),
      ).toHaveLength(1);
      expect(root.view.tray.removed).toHaveLength(1);
    });

    it("posts the refusal once whether Rust refused it or the record did", async () => {
      const text = `Scan refused - 1 problem: ${GAP_LINE}`;
      const refusals = (root: Root) =>
        root.view.tray.posted
          .map((one) => one.input)
          .filter((input) => input.text.startsWith("Scan refused"));

      for (const kind of ["run", "outcome"] as const) {
        const { root, opened, host } = await begin({
          alpha: { gaps: [gapOf(GAP_LINE)] },
        });
        const delivery = root.delivery.hold(kind);

        try {
          host.run(null);
          await reaches(root, () =>
            root.service.started.length > opened ? true : undefined,
          );
          await root.service.signal(1500);
        } finally {
          delivery.release();
        }

        await settledRun(root, opened);
        await root.service.signal(1500);

        expect(refusals(root)).toEqual([{ kind: "warning", text }]);
        disposeRoots();
      }
    });
  });
});

describe("the preflight flow", () => {
  describe("a refused Scan with an explorer open", () => {
    it("posts the warning when the cache is adopted", async () => {
      const gaps = [
        gapOf(GAP_LINE),
        { code: "environment", suite: null, line: "cargo is missing" },
      ];
      const { root, host } = await begin(
        { alpha: { gaps } },
        {
          files: {
            ...sampleFiles(),
            ".recognizer/cache/scan.typescript.json": JSON.stringify(
              committedScan(),
            ),
          },
        },
      );

      expect(root.view.explorers).toHaveLength(1);
      expect(root.view.explorer()?.loads[0]?.scans.length).toBeGreaterThan(0);

      host.run(null);
      await reaches(root, postedText(root, /^Scan refused/));

      const refusals = root.view.tray.posted
        .map((one) => one.input)
        .filter((input) => lifecycle.test(input.text));

      expect(refusals.at(-1)).toEqual({
        kind: "warning",
        text: `Scan refused - 2 problems: ${GAP_LINE}`,
      });
    });
  });

  it("hides an ended record the window opened with and shows a running one", async () => {
    const gate = gated();
    const root = await beginOpen(
      { alpha: { gate } },
      { folderKnown: false, alignedWallClock: true },
    );
    const earlier = startExternal(root, { describe: false, sense: ["alpha"] });

    gate.open();

    await earlier.until(() => earlier.lines.find((line) => "outcome" in line));

    root.assignFolder();
    await reaches(root, () => root.view.explorer() ?? undefined);
    await root.service.signal(1500);
    await reaches(
      root,
      () => root.view.explorer()?.host.runView?.().adoptedAtOpen ?? undefined,
    );

    const host = root.view.explorer()?.host;
    const adopted = host?.runView?.().adoptedAtOpen;

    expect(adopted).toEqual(expect.any(String));

    gate.hold();

    const next = startExternal(root, { describe: false, sense: ["alpha"] });

    await untilTogether(root, next, () =>
      host?.runView?.().run?.state === "running" &&
      host?.runView?.().run?.id !== adopted
        ? true
        : undefined,
    );

    expect(host?.runView?.().adoptedAtOpen).toBe(adopted);
    expect(host?.runView?.().run?.id).not.toBe(adopted);
    gate.open();
  });
});

describe("attaching to a scan still running from before", () => {
  const cachedFiles = {
    ".recognizer/cache/scan.typescript.json": JSON.stringify(committedScan()),
  };

  const gatedScanner =
    (hold: Gate): Program =>
    (call) => {
      const real = typescriptScanner();

      if (call.args[0] !== "run") {
        return real(call);
      }

      return (async () => {
        await Promise.race([hold.wait(), call.whenKilled()]);

        return real(call);
      })();
    };

  const attaching = async (cache: boolean) => {
    const gate = gated();
    const starts: unknown[] = [];
    const stops: unknown[] = [];
    const root = await beginOpen(
      { alpha: { gate } },
      {
        folderKnown: false,
        alignedWallClock: true,
        files: { ...sampleFiles(), ...(cache ? cachedFiles : {}) },
        ...(cache
          ? {}
          : { override: { "recognizer-scan-typescript": gatedScanner(gate) } }),
        record: (command, args) => {
          if (command === "core_call" && args.op === "scan.start") {
            starts.push(args);
          }

          if (command === "core_call" && args.op === "scan.stop") {
            stops.push(args);
          }
        },
      },
    );
    const other = startExternal(root, { describe: false, sense: ["alpha"] });

    await other.advance(600);
    root.assignFolder();

    return { root, other, gate, starts, stops };
  };

  const seen = async (cache: boolean) => {
    const made = await attaching(cache);

    if (cache) {
      await reaches(made.root, () => made.root.view.explorer() ?? undefined);
    }

    await untilTogether(made.root, made.other, () =>
      made.root.view.explorer()?.host.runView?.().run?.state === "running" ||
      (!cache && made.root.view.opens.length > 0)
        ? true
        : undefined,
    );

    return made;
  };

  const finished = (made: Awaited<ReturnType<typeof attaching>>) => {
    made.gate.open();

    return untilTogether(made.root, made.other, () =>
      made.root.view.explorer()?.host.external?.() === false ||
      (made.root.view.explorers.length > 0 &&
        made.root.view.explorer()?.host.running() === false)
        ? true
        : undefined,
    );
  };

  it("attaches to a live run on open and hands a later start to core, which attaches again", async () => {
    const made = await seen(true);
    const { root, starts } = made;
    const host = root.view.explorer()?.host;

    expect(host?.runView?.().run?.state).toBe("running");
    expect(host?.external?.()).toBe(true);
    expect(starts).toHaveLength(1);

    void host?.run(null);
    await reaches(root, () => (starts.length >= 2 ? true : undefined));

    expect(starts).toHaveLength(2);

    await made.other.advance(500);
    await reaches(root, () =>
      host?.running() === true && host?.external?.() === true
        ? true
        : undefined,
    );
    await root.service.signal(1500);

    expect(host?.running()).toBe(true);
    expect(host?.external?.()).toBe(true);
    expect(blockedPosts(root)).toEqual([]);
    expect(posts(root)).toEqual([]);
    expect(
      root.view.tray.posted
        .map((one) => one.input)
        .filter((input) => lifecycle.test(input.text))
        .map((input) => input.kind),
    ).toEqual(["info"]);

    await finished(made);
  });

  it("Stop on an attached run calls the port stop and settles when the record ends", async () => {
    const made = await attaching(true);
    const { root, other, stops } = made;

    await reaches(root, () => root.view.explorer() ?? undefined);
    await untilTogether(root, other, () =>
      root.view.explorer()?.host.external?.() === true ? true : undefined,
    );

    const host = root.view.explorer()?.host;

    expect(host?.external?.()).toBe(true);

    void host?.stop();
    await root.service.signal(500);

    expect(stops).toHaveLength(1);

    other.send("scan.stop", { repository: root.repository });

    await untilTogether(root, other, () =>
      host?.external?.() === false ? true : undefined,
    );

    await untilTogether(root, other, () =>
      host?.running() === false && root.view.progress.at(-1) === null
        ? true
        : undefined,
    );

    expect(stops).toHaveLength(1);
    expect(host?.external?.()).toBe(false);
    expect(host?.running()).toBe(false);
    expect(root.view.progress.at(-1)).toBeNull();
    expect(root.view.explorers).toHaveLength(1);
  });

  it("an attached run that ended while the result was in flight is ended once", async () => {
    const flight = new Gate();
    const gate = gated();
    const root = await beginOpen(
      { alpha: { gate } },
      {
        folderKnown: false,
        alignedWallClock: true,
        files: { ...sampleFiles(), ...cachedFiles },
        holds: { "scan.start": flight },
      },
    );

    flight.hold();

    const other = startExternal(root, { describe: false, sense: ["alpha"] });

    await other.advance(600);
    root.assignFolder();
    await reaches(root, () => root.view.explorer() ?? undefined);
    await untilTogether(root, other, () =>
      root.view.explorer()?.host.runView?.().run?.state === "running"
        ? true
        : undefined,
    );

    gate.open();
    await untilTogether(root, other, () =>
      root.view.explorer()?.host.external?.() === false ? true : undefined,
    );
    flight.open();
    await root.service.signal(2000);

    expect(root.view.explorer()?.host.external?.()).toBe(false);
    expect(root.view.explorers).toHaveLength(1);
    expect(root.view.explorer()?.loads[0]?.scans.length).toBeGreaterThan(0);
  });

  it("an attached open with no cache holds the gate until the run ends", async () => {
    const made = await attaching(false);
    const { root, other } = made;

    await untilTogether(root, other, () =>
      made.starts.length > 0 ? true : undefined,
    );
    await root.service.signal(1000);

    expect(root.view.explorers).toHaveLength(0);

    made.gate.open();
    await reaches(root, () => root.view.explorer() ?? undefined);

    expect(root.view.explorers).toHaveLength(1);
  });

  it("shows the attached state with no explorer when the open scan attaches to a command-line scan and nothing is cached", async () => {
    const made = await attaching(false);
    const { root, other } = made;

    await untilTogether(root, other, () =>
      made.starts.length > 0 ? true : undefined,
    );
    await reaches(root, () =>
      root.view.shown.includes("holding") ? true : undefined,
    );

    expect(root.view.explorers).toHaveLength(0);
    expect(root.view.shown).toContain("holding");
    expect(root.view.messages).toEqual([]);

    made.gate.open();
    await reaches(root, () => root.view.explorer() ?? undefined);
  });

  it("an attached open with a cache draws the explorer from it", async () => {
    const made = await seen(true);
    const { root } = made;

    expect(root.view.explorers).toHaveLength(1);
    expect(root.view.explorer()?.loads[0]?.scans.length).toBeGreaterThan(0);
    expect(root.view.explorer()?.host.external?.()).toBe(true);

    await finished(made);
  });
});

describe("the opening scan's timing from the snapshot", () => {
  const holdingScanner = (holder: { gate: Gate | null }): Program => {
    const real = typescriptScanner();

    return (call) => {
      const hold = holder.gate;

      if (call.args[0] !== "run" || hold === null) {
        return real(call);
      }

      return (async () => {
        const result = Promise.resolve(real(call));

        await Promise.race([hold.wait(), call.whenKilled()]);

        return result;
      })();
    };
  };

  const externalExtract = async () => {
    const holder: { gate: Gate | null } = { gate: null };
    const { root, host } = await begin(
      { alpha: {} },
      { override: { "recognizer-scan-typescript": holdingScanner(holder) } },
    );

    changeSource(root);
    holder.gate = gated();

    const other = startExternal(root, { describe: false, sense: ["alpha"] });

    await untilTogether(root, other, () =>
      host.external?.() === true && host.runView?.().run?.state === "checking"
        ? true
        : undefined,
    );

    return { root, host, other, hold: holder.gate };
  };

  it("shows a language the registered sensors do not know", async () => {
    const { root, host, other, hold } = await externalExtract();

    hold.open();
    await untilTogether(root, other, () =>
      host.running() === false ? true : undefined,
    );

    await reaches(root, () =>
      host.runView?.().progress.languages?.includes("typescript")
        ? true
        : undefined,
    );

    expect(host.runView?.().progress.languages).toEqual(["typescript"]);
  });

  it("answerDescribe with no ask does nothing and with an ask calls the port once", async () => {
    const answers: unknown[] = [];
    const gate = gated();
    const { root, host } = await begin(
      { alpha: { gate } },
      {
        describer: describerProgram(),
        ticks: { ...FRESH, describe: true },
        record: (command, args) => {
          if (command === "core_call" && args.op === "confirm.answer") {
            answers.push((args.args as { describe: unknown }).describe);
          }
        },
      },
    );

    await host.answerDescribe(true);
    await root.service.signal(500);

    expect(answers).toEqual([]);

    const other = startExternal(root, {
      describe: "stale",
      sense: ["alpha"],
      confirmAbove: 0,
    });

    await untilTogether(root, other, () =>
      host.describeAsk() === null ? undefined : true,
    );
    void host.answerDescribe(true);
    await untilTogether(root, other, () =>
      answers.length > 0 ? true : undefined,
    );

    expect(answers).toEqual([true]);
    gate.open();
  });
});

describe("the lifecycle messages of a scan", () => {
  it("withdraws only the extract message the failure names and keeps the other", async () => {
    const broken = { on: false };
    const real = typescriptScanner();
    const failing = failingScanner("typescript", "boom");
    const { root, opened, host } = await begin(
      { alpha: {} },
      {
        alignedWallClock: true,
        files: sampleFiles(),
        override: {
          "recognizer-scan-typescript": (call) =>
            broken.on && call.args[0] === "run" ? failing(call) : real(call),
          "recognizer-scan-python": failingScanner("python", "bust"),
        },
      },
    );

    root.io.files.writeFile(
      `${root.repository}/api/src/tool.py`,
      "def tool():\n    return 1\n",
    );
    changeSource(root);
    broken.on = true;

    const postedBefore = root.view.tray.posted.length;
    const removedBefore = root.view.tray.removed.length;

    host.run(null);
    await reaches(root, postedText(root, /^python failed/));
    await reaches(root, postedText(root, /^typescript failed/));
    await reaches(root, postedText(root, /^Scan failed/));
    await settledRun(root, opened);

    const posted = root.view.tray.posted.slice(postedBefore);
    const removed = root.view.tray.removed.slice(removedBefore);
    const texts = posted.map((one) => one.input.text);
    const python = posted.find((one) => /^python failed/.test(one.input.text));

    expect(
      texts.filter((text) => text.startsWith("Scan started")),
    ).toHaveLength(1);
    expect(texts).toContain("python failed: scanner-failed - exit 1: bust");
    expect(texts).toContain("typescript failed: scanner-failed - exit 1: boom");
    expect(removed).toEqual([python?.id]);
    expect(
      posted.filter((one) => one.input.text.startsWith("Scan failed")),
    ).toHaveLength(1);
    expect(texts).toContain(
      "Scan failed - scan: scanner-failed - exit 1: bust",
    );
  });
});

describe("the extract total and duration of a run", () => {
  it("shows a language's total and the awake duration core recorded for its run", async () => {
    const gate = gated();
    const { root, opened, host } = await begin(
      { alpha: { gate } },
      {
        alignedWallClock: true,
        override: {
          "recognizer-scan-typescript": typescriptScanner({
            events: [event({ event: "start", total: 40, unit: "files" })],
          }),
        },
      },
    );

    changeSource(root);
    host.run(null);
    await reaches(root, () =>
      host.runState().started === "alpha" ? true : undefined,
    );

    await reaches(root, () =>
      host.runView?.().progress.extractRuns.typescript?.total === 40 &&
      typeof host.runView?.().progress.extractRuns.typescript?.durationMs ===
        "number"
        ? true
        : undefined,
    );

    const run = host.runView?.().progress.extractRuns.typescript;

    expect(run?.total).toBe(40);
    expect(typeof run?.durationMs).toBe("number");

    gate.open();
    await settledRun(root, opened);
  });
});

describe("the states only the real root reaches", () => {
  const sensorsFailed = (root: Root) =>
    root.view.tray.posted
      .map((one) => one.input.text)
      .filter((text) => /^Sensors failed/.test(text));

  it("posts Sensors failed once when a refresh cannot read the sensors", async () => {
    const failing: string[] = [];
    const { root, host } = await begin({ alpha: {} }, { failing });

    failing.push("inputs.read");
    await host.refresh();
    await root.service.signal(500);

    expect(sensorsFailed(root)).toEqual([
      "Sensors failed: Error: inputs.read failed",
    ]);
  });

  const unreadable = {
    "an app-started scan finishes": async (
      root: Root,
      host: Awaited<ReturnType<typeof begin>>["host"],
      gate: Gate,
      failing: string[],
    ) => {
      await reaches(root, () =>
        host.runState().started === "alpha" ? true : undefined,
      );
      failing.push("inputs.read");
      gate.open();
    },
    "an app-started scan is stopped": async (
      root: Root,
      host: Awaited<ReturnType<typeof begin>>["host"],
      _gate: Gate,
      failing: string[],
    ) => {
      await reaches(root, () =>
        host.runState().started === "alpha" ? true : undefined,
      );
      failing.push("inputs.read");
      host.stop();
    },
  };

  for (const [way, act] of Object.entries(unreadable)) {
    it(`posts Sensors failed and ends the run when the sensors cannot be read after ${way}`, async () => {
      const failing: string[] = [];
      const gate = gated();
      const { root, opened, host } = await begin(
        { alpha: { gate } },
        { failing },
      );

      host.run(null);
      await act(root, host, gate, failing);
      await settledRun(root, opened);

      expect(sensorsFailed(root).length).toBeGreaterThan(0);
      expect(host.running()).toBe(false);
    });
  }

  it("posts Sensors failed and ends the run when the sensors cannot be read after a command-line scan is stopped", async () => {
    const failing: string[] = [];
    const gate = gated();
    const { root, host } = await begin({ alpha: { gate } }, { failing });
    const other = startExternal(root, { describe: false, sense: ["alpha"] });

    other.advance(300);
    await reaches(root, () => (host.external?.() === true ? true : undefined));
    failing.push("inputs.read");
    other.send("scan.stop", { repository: root.repository });
    other.advance(3000);
    await root.service.signal(3000);

    expect(sensorsFailed(root).length).toBeGreaterThan(0);
    expect(host.running()).toBe(false);
  });

  it("posts the hours and minutes for a scan that runs over an hour", async () => {
    const gate = gated();
    const { root, opened, host } = await begin(
      { alpha: { gate } },
      { alignedWallClock: true, polls: { activeMs: 60_000, idleMs: 60_000 } },
    );

    host.run(null);
    await reaches(root, () =>
      host.runState().started === "alpha" ? true : undefined,
    );
    await root.service.signal(3_700_000);
    gate.open();
    await root.service.signal(120_000);
    await settledRun(root, opened);
    await reaches(root, postedText(root, /^Scan complete - 1h [0-9]+m$/));

    expect(
      root.view.tray.posted.some((one) =>
        /^Scan complete - 1h [0-9]+m$/.test(one.input.text),
      ),
    ).toBe(true);
  });
});

describe("the failure messages and refusals only the real root reaches", () => {
  const wholeScanFailure = (stderr: string) => ({
    alignedWallClock: true,
    withholdOpenRecords: true,
    override: {
      "recognizer-scan-typescript": failingWith(typescriptScanner(), stderr),
    },
  });

  it("runs the Open log action by opening the run log in the editor", async () => {
    const calls: Record<string, unknown>[] = [];
    const { root, opened, host } = await begin(
      { alpha: {}, beta: { fails: true } },
      {
        ...wholeScanFailure("boom\n"),
        record: (command, args) => {
          if (command === "open_in_editor") {
            calls.push(args);
          }
        },
      },
    );

    host.run(null);
    await settledRun(root, opened);
    await reaches(root, postedText(root, /^Scan failed/));

    const log = root.view.tray.attached.find(
      (one) => one.extra.label === "Open log",
    );

    expect(log).toBeDefined();
    expect(calls).toEqual([]);

    log?.extra.run();
    await reaches(root, () => (calls.length > 0 ? true : undefined));

    expect(calls).toHaveLength(1);
    expect(String(calls[0]?.relative)).toMatch(
      /^\.recognizer\/cache\/log\/.+-scan\.json$/,
    );
  });

  it("merges the extract failure message into the whole-scan failure when the reason is longer than the record bound", async () => {
    const { root, opened, host } = await begin(
      { alpha: {}, beta: { fails: true } },
      wholeScanFailure(`${"x".repeat(9000)}\n`),
    );

    host.run(null);
    await settledRun(root, opened);
    await reaches(root, postedText(root, /^Scan failed/));

    const extract = root.view.tray.posted.find((one) =>
      one.input.text.startsWith("typescript failed:"),
    );

    expect(extract).toBeDefined();
    expect(root.view.tray.removed).toEqual([extract?.id]);
  });

  it("clears the running state when the run record vanishes under a command-line scan", async () => {
    const gate = gated();
    const { root, host } = await begin({ alpha: { gate } });
    const explorers = root.view.explorers.length;
    const other = startExternal(root, { describe: false, sense: ["alpha"] });

    other.advance(300);
    await reaches(root, () => (host.external?.() === true ? true : undefined));

    expect(host.running()).toBe(true);

    root.io.remove(`${root.repository}/.recognizer/cache/scan-running.json`);
    await root.service.signal(3000);
    other.advance(1500);
    await reaches(root, () =>
      !host.running() &&
      host.external?.() === false &&
      root.view.progress.at(-1) === null
        ? true
        : undefined,
    );

    expect(host.running()).toBe(false);
    expect(host.external?.()).toBe(false);
    expect(root.view.progress.at(-1)).toBeNull();
    expect(root.view.explorers.length).toBe(explorers);
    gate.open();
  });

  describe("a first open refused for the toolchain", () => {
    const GAPS = {
      unavailable: {
        kind: "gaps",
        gaps: [
          {
            id: "toolchain:recognizer",
            line: "recognizer is not installed",
            needs: ["recognizer"],
          },
        ],
      },
    };

    const refused = async (
      files: Record<string, string>,
      failing: string[] = [],
    ) => {
      const { config, programs } = sensorsOf({ alpha: {} });
      const root = await inProcessAppRoot({
        config,
        programs,
        replies: { "scan.start": GAPS },
        failing,
        files: { ...sampleFiles(), ...files },
        ticks: FRESH,
      });

      await reaches(root, () =>
        root.view.messages.length > 0 || root.view.explorers.length > 0
          ? true
          : undefined,
      );
      await root.service.signal(1500);

      return root;
    };

    const cached = {
      ".recognizer/cache/scan.typescript.json": JSON.stringify(committedScan()),
    };

    it("blocks with no explorer when the first open is refused for the toolchain and nothing is cached", async () => {
      const root = await refused({});

      expect(root.view.explorers.length).toBe(0);
      expect(root.view.messages.map((one) => one.text)).toContain(
        "1 problem: recognizer is not installed",
      );
    });

    it("blocks and reports the failed read when the cache cannot be read after the first open is refused for the toolchain", async () => {
      const root = await refused(cached, ["structure.read"]);

      expect(root.view.explorers.length).toBe(0);
      expect(root.view.messages.map((one) => one.text)).toContain(
        "1 problem: recognizer is not installed",
      );
      expect(root.view.tray.posted.map((one) => one.input.text)).toContain(
        "The last scan could not be read: Error: structure.read failed",
      );
    });

    it("opens the cached scan and blocks nothing when the first open is refused for the toolchain", async () => {
      const root = await refused(cached);

      expect(root.view.explorers.length).toBe(1);
      expect(root.view.messages).toEqual([]);
    });
  });
});

describe("external while a start awaits its attach reply", () => {
  it("reads a command-line run as external before the attach reply arrives", async () => {
    const flight = new Gate();
    const { root, host } = await begin(
      { alpha: {} },
      { alignedWallClock: true, holds: { "scan.start": flight } },
    );
    const at = root.io.timers.now();

    root.io.files.writeFile(
      `${root.repository}/.recognizer/cache/scan-running.json`,
      JSON.stringify({
        version: 6,
        run_id: "run-from-the-command-line",
        pid: 4242,
        pgid: 4242,
        started_at: new Date(at).toISOString(),
        started_by: "cli",
        repository: root.repository,
        sensors: ["alpha"],
        describe: false,
        suites: {},
        phase: "running",
        ended_at: null,
        exit: null,
        gaps: [],
        failure: null,
        commit: null,
        ran: null,
        languages: null,
      }),
    );
    await root.service.signal(3000);
    await reaches(root, () =>
      host.runView?.().run?.state === "running" ? true : undefined,
    );

    flight.hold();
    void host.run(null);
    await root.service.signal(100);

    expect(host.runView?.().run?.state).toBe("running");
    expect(host.runView?.().run?.startedBy).toBe("cli");
    expect(host.external?.()).toBe(true);

    flight.open();
    await root.service.signal(2000);
  });

  it("keeps the app's own run not external while it starts", async () => {
    const gate = gated();
    const { root, host } = await begin(
      { alpha: { gate } },
      { alignedWallClock: true },
    );

    void host.run(null);
    await reaches(root, () =>
      host.runView?.().run?.state === "running" ? true : undefined,
    );

    expect(host.runView?.().run?.state).toBe("running");
    expect(host.external?.()).toBe(false);

    gate.open();
    await root.service.signal(2000);
  });

  it("reads this window's own run as not external while it starts", async () => {
    const gate = gated();
    const { root, host } = await begin(
      { alpha: { gate } },
      { alignedWallClock: true },
    );

    void host.run(null);
    await reaches(root, () =>
      host.runView?.().run?.startedFrom === "w-1" ? true : undefined,
    );

    expect(host.runView?.().run?.state).toBe("running");
    expect(host.external?.()).toBe(false);

    gate.open();
    await root.service.signal(2000);
  });

  it("reads another window's run as external before the attach reply arrives", async () => {
    const gate = gated();
    const flight = new Gate();
    const { root, host } = await begin(
      { alpha: { gate } },
      { alignedWallClock: true, holds: { "scan.start": flight } },
    );

    await root.service.call("scan.start", {
      repository: root.repository,
      window: "w-2",
      describe: false,
      sense: ["alpha"],
    });
    await reaches(root, () =>
      host.runView?.().run?.state === "running" ? true : undefined,
    );

    expect(host.runView?.().run?.startedBy).toBe("app");
    expect(host.runView?.().run?.startedFrom).toBe("w-2");

    flight.hold();
    void host.run(null);
    await root.service.signal(100);

    expect(host.external?.()).toBe(true);

    flight.open();
    gate.open();
    await root.service.signal(2000);
    await reaches(root, () => (host.running() === false ? true : undefined));
  });

  it("reads an app run with no window by the attach reply", async () => {
    const gate = gated();
    const flight = new Gate();
    const { root, host } = await begin(
      { alpha: { gate } },
      { alignedWallClock: true, holds: { "scan.start": flight } },
    );
    const other = startExternal(root, { describe: false, sense: ["alpha"] });

    await untilTogether(root, other, () =>
      host.runView?.().run?.state === "running" ? true : undefined,
    );

    expect(host.runView?.().run?.startedBy).toBe("app");
    expect(host.runView?.().run?.startedFrom).toBeNull();

    flight.hold();
    void host.run(null);
    await root.service.signal(100);

    expect(host.external?.()).toBe(false);

    flight.open();
    gate.open();
    await untilTogether(root, other, () =>
      host.running() === false ? true : undefined,
    );
  });
});

describe("an attached result against the scan's own record", () => {
  it("ends once with the scan's own finished record when attaching to a scan that finished before the outcome", async () => {
    const replies: Record<string, unknown> = {};
    const start = new Gate();
    const gate = gated();
    const { root, host } = await begin(
      { alpha: { gate } },
      { alignedWallClock: true, replies, holds: { "scan.start": start } },
    );

    start.hold();

    const outcome = root.delivery.hold("outcome");

    host.run(null);
    await root.service.signal(500);

    const other = root.second();

    await other.advance(2000);
    other.send("scan.start", {
      repository: root.repository,
      describe: false,
      sense: ["alpha"],
    });
    await other.advance(300);
    await untilTogether(root, other, () =>
      host.runView?.().run?.state === "running" ? true : undefined,
    );
    replies["scan.status"] = { running: true };
    start.open();
    await root.service.signal(1500);
    gate.open();
    await untilTogether(root, other, () =>
      host.runView?.().run?.state === "finished" ? true : undefined,
    );
    outcome.release();
    await untilTogether(root, other, () => {
      const posted = root.view.tray.posted.map((one) => one.input.text);
      const from = posted.findIndex((one) => /^Scan started - Alpha/.test(one));

      return from >= 0 &&
        posted.slice(from).some((one) => /^Scan complete/.test(one))
        ? true
        : undefined;
    });
    await root.service.signal(3000);

    const texts = root.view.tray.posted.map((one) => one.input.text);
    const attachedAt = texts.findIndex((one) =>
      /^Scan started - Alpha/.test(one),
    );

    expect(attachedAt).toBeGreaterThanOrEqual(0);
    expect(
      texts.slice(attachedAt).filter((one) => /^Scan complete/.test(one)),
    ).toHaveLength(1);
    expect(host.running()).toBe(false);
  });
});

describe("two flows reading the cache for one adoption", () => {
  const heldExtract =
    (hold: Gate): Program =>
    (call) => {
      const real = typescriptScanner();

      if (call.args[0] !== "run") {
        return real(call);
      }

      return (async () => {
        await Promise.race([hold.wait(), call.whenKilled()]);

        return real(call);
      })();
    };

  it("adopts once when a second settle finds the first already adopted", async () => {
    const adopts = adoptions();
    const read = new Gate();
    const extract = gated();
    const holds: Record<string, Gate> = {};
    let reads = 0;

    Object.defineProperty(holds, "structure.read", {
      enumerable: true,
      get: () => {
        reads += 1;

        return reads === 1 ? read : undefined;
      },
    });
    read.hold();

    const root = await beginOpen(
      { alpha: {} },
      {
        folderKnown: false,
        alignedWallClock: true,
        files: {
          ...sampleFiles(),
          ".recognizer/cache/scan.typescript.json": JSON.stringify(
            committedScan(),
          ),
        },
        override: { "recognizer-scan-typescript": heldExtract(extract) },
        holds,
        record: adopts.record,
      },
    );
    const other = startExternal(root, { describe: false, sense: ["alpha"] });

    await other.advance(600);
    root.assignFolder();
    await untilTogether(root, other, () => (reads === 1 ? true : undefined));

    expect(adopts.count()).toBe(0);

    extract.open();
    await untilTogether(root, other, () =>
      adopts.count() > 0 ? true : undefined,
    );
    read.open();
    await root.service.signal(2000);

    expect(adopts.count()).toBe(1);
  });
});

describe("an earlier scan's failure", () => {
  const FAILED = "Scan failed - scan: scanner-failed - exit 1: boom";

  const failsOnlyTheFirstRun = (): Program => {
    const real = typescriptScanner();
    const failed = failingWith(real, "boom\n");
    let runs = 0;

    return (call) => {
      if (call.args[0] !== "run") {
        return real(call);
      }

      runs += 1;

      return runs === 1 ? failed(call) : real(call);
    };
  };

  async function afterFailedScan() {
    const gate = gated();
    const { root, host } = await begin(
      { alpha: { gate } },
      {
        alignedWallClock: true,
        held: ["run"],
        override: { "recognizer-scan-typescript": failsOnlyTheFirstRun() },
      },
    );
    const records = root.delivery.hold("run");

    await root.service.signal(3000);

    return { root, host, records, gate, started: root.service.started.length };
  }

  const failureTexts = (root: Root) =>
    root.view.tray.posted
      .map((one) => one.input.text)
      .filter((text) => text.startsWith("Scan failed"));

  it("posts_the_earlier_scans_failure_from_core_while_the_next_scan_runs", async () => {
    const { root, host, records, gate, started } = await afterFailedScan();

    host.run(null);
    await reaches(root, () =>
      root.service.started.length > started && host.running()
        ? true
        : undefined,
    );
    await reaches(root, postedText(root, /^Scan failed/));

    expect(failureTexts(root)).toEqual([FAILED]);
    expect(host.running()).toBe(true);

    records.release(endedRecord);
    await root.service.signal(1500);

    expect(failureTexts(root)).toEqual([FAILED]);
    expect(host.running()).toBe(true);

    gate.open();
    await settledRun(root, started);
    await reaches(root, postedText(root, /^Scan complete/));

    expect(failureTexts(root)).toEqual([FAILED]);
    expect(
      root.view.tray.posted.filter((one) =>
        /^Scan complete/.test(one.input.text),
      ),
    ).toHaveLength(1);
  });

  it("posts_the_earlier_scans_failure_once_when_the_snapshot_republishes_the_notice", async () => {
    const { root, host, gate, started } = await afterFailedScan();

    host.run(null);
    await reaches(root, postedText(root, /^Scan failed/));
    await root.service.signal(1500);
    await root.service.signal(1500);
    await root.service.signal(1500);

    expect(host.running()).toBe(true);
    expect(failureTexts(root)).toEqual([FAILED]);

    gate.open();
    await settledRun(root, started);
  });

  it("posts_nothing_when_a_notice_arrives_with_no_own_scan_in_flight", async () => {
    const gate = gated();
    const { root, host } = await begin(
      { alpha: { gate } },
      {
        alignedWallClock: true,
        held: ["run"],
        override: { "recognizer-scan-typescript": failsOnlyTheFirstRun() },
      },
    );

    root.delivery.hold("run");

    gate.open();

    const first = startExternal(root, { describe: false, sense: ["alpha"] });

    await first.until(() => first.lines.find((line) => "outcome" in line));

    gate.hold();

    const next = startExternal(root, { describe: false, sense: ["alpha"] });

    await untilTogether(root, next, () =>
      host.runView?.().run?.state === "running" ? true : undefined,
    );
    await root.service.signal(1500);

    expect(failureTexts(root)).toEqual([]);

    gate.open();
  });

  it("posts_nothing_for_an_earlier_scans_finished_end_that_lands_after_the_next_scan_started", async () => {
    const gate = gated();
    const { root, host } = await begin(
      { alpha: { gate } },
      { alignedWallClock: true, held: ["run"] },
    );
    const records = root.delivery.hold("run");

    gate.open();
    await root.service.signal(3000);

    const started = root.service.started.length;

    gate.hold();
    host.run(null);
    await reaches(root, () =>
      root.service.started.length > started && host.running()
        ? true
        : undefined,
    );

    records.release(endedRecord);
    await root.service.signal(1500);

    expect(failureTexts(root)).toEqual([]);
    expect(host.running()).toBe(true);
    expect(
      root.view.tray.posted.filter((one) =>
        /^Scan complete/.test(one.input.text),
      ),
    ).toHaveLength(0);

    gate.open();
    await settledRun(root, started);
  });

  it("posts_nothing_for_an_earlier_failure_already_reported_from_its_own_record", async () => {
    const { root, host, records, gate, started } = await afterFailedScan();

    records.release(endedRecord);
    await reaches(root, postedText(root, /^Scan failed/));
    await root.service.signal(1500);

    host.run(null);
    await reaches(root, () =>
      root.service.started.length > started && host.running()
        ? true
        : undefined,
    );
    await root.service.signal(1500);

    expect(failureTexts(root)).toEqual([FAILED]);

    gate.open();
    await settledRun(root, started);
  });
});
