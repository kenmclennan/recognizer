import { Repository, type RunReport } from "@recognizer/core";
import type { ScanRunRecord } from "recognizer";
import { describe, expect, it } from "vitest";
import type { ScanOrigin } from "../../src/footer-scan";
import type { MessageAction, MessageInput } from "../../src/message-tray";
import {
  createRescanner,
  type ProgressUpdate,
  type RescanPorts,
} from "../../src/rescanner";
import { fakeRunSnapshot } from "../../src/run-snapshot-fake";
import {
  type FakeSummary,
  fakeScan,
  NO_PLAN_DATA,
  planFromFacts,
} from "../../src/scan-fake";
import { OPEN_RUN } from "../../src/scan-freshness";
import type { Loaded } from "../../src/scan-loading";
import { registeredWith } from "./look-support";

const ORIGIN: ScanOrigin = { branch: "main", commit: "a1b2c3d" };
const OK: Loaded = {
  modules: ["a.py"],
  scans: [],
  repository: Repository.empty,
  policy: null,
  baseline: null,
  notices: [],
  findings: [],
  split: {},
  measured: {},
  sensors: [],
};

const record = (over: Partial<ScanRunRecord> = {}): ScanRunRecord => ({
  version: 5,
  suites: {},
  run_id: "run-1",
  pid: 4242,
  pgid: 4242,
  started_at: new Date(Date.now() + 60_000).toISOString(),
  started_by: "cli",
  repository: "/work/repo",
  sensors: ["alpha", "mut"],
  describe: true,
  phase: "running",
  ended_at: null,
  exit: null,
  gaps: [],
  failure: null,
  commit: null,
  ran: null,
  ...over,
});
type Report = RunReport | FakeSummary;
const started = (name: string): Report => ({
  kind: "plugin-started",
  name,
  progress: null,
});
const extract: Report = { kind: "extract-planned", languages: ["python"] };
const current: Report = { kind: "extract-current" };
const describing = (total: number): Report => ({
  kind: "plugin-started",
  name: "describe",
  progress: { done: 0, total, unit: "files" },
  phase: "describe",
});
const sensing = (_total: number): Report => ({
  kind: "structure",
  state: "done",
  files: 0,
});
const entry = (phase: string, name: string, reason?: string): Report => {
  if (phase === "describe") {
    return {
      kind: "plugin-item",
      name: "describe",
      item: name,
      ok: reason === undefined,
      reason: reason ?? "",
      phase: "describe",
    };
  }

  const where = phase === "extract" ? { phase: "extract" as const } : {};

  return reason === undefined
    ? { kind: "plugin-ended", name, state: "finished", ...where }
    : {
        kind: "plugin-ended",
        name,
        state: "failed",
        failure: { reason, diagnosis: null },
        ...where,
      };
};
const summary: Report = { kind: "summary", exit: 0, log: null };
const preflightOk: Report = { kind: "running" };
const LOG = "x-scan";
const ENDED_AT = "2026-11-10T09:00:05.000Z";
const summaryLogged = (exit: number): Report => ({
  kind: "summary",
  exit,
  log: LOG,
});

function harness(scan = fakeScan(), over: Partial<RescanPorts<string>> = {}) {
  const log: string[] = [];
  const updates: ProgressUpdate[] = [];
  const posted: MessageInput[] = [];
  const lifecycle: MessageInput[] = [];
  const attached: { id: number; extra: MessageAction }[] = [];
  const snapshot = fakeRunSnapshot(scan);
  const ports: RescanPorts<string> = {
    port: scan,
    snapshot,
    registered: async () =>
      registeredWith([
        { name: "alpha", display: "Alpha", runsTests: false },
        { name: "beta", display: "Beta", runsTests: false },
        { name: "mut", display: "Mutation", runsTests: true },
      ]),
    load: () => OK,
    sense: async (loaded) => {
      log.push("sense");

      return loaded;
    },
    resense: async () => {
      log.push("resense");

      return OK;
    },
    adopt: async () => {
      log.push("adopt");

      return ORIGIN;
    },
    carry: () => {
      log.push("carry");

      return "carried";
    },
    replace: (_loaded, carried) => log.push(`replace:${carried}`),
    update: () => false,
    adopted: (origin) => log.push(`adopted:${origin.commit}`),
    describedLine: () => log.push("described"),
    progress: (update) => {
      updates.push(update);
    },
    settled: () => log.push("settled"),
    attached: () => log.push("attached"),
    hasExplorer: () => false,
    blocked: (text) => log.push(`blocked:${text}`),
    withdraw: (id) => log.push(`withdraw:${id}`),
    post: (input) => {
      if (/^Scan (started|complete|failed|refused)/.test(input.text)) {
        lifecycle.push(input);

        return null;
      }

      posted.push(input);
      log.push(`post:${input.kind}:${input.text}`);

      return posted.length;
    },
    attach: (id, extra) => attached.push({ id, extra }),
    openLog: (path) => log.push(`openLog:${path}`),
    show: (target) => log.push(`show:${target.kind}`),
    ...over,
  };

  scan.plan = async (request) => {
    const registered = await ports.registered();

    return planFromFacts(request, {
      ...NO_PLAN_DATA,
      describerRegistered: registered.describerRegistered,
      sensors: registered.sensors.map((one) => ({ ...one, scoped: false })),
    });
  };

  if (over.now) {
    scan.now = over.now;
  }

  return {
    log,
    updates,
    posted,
    lifecycle,
    attached,
    scan,
    snapshot,
    rescanner: createRescanner(ports),
  };
}

const texts = (updates: ProgressUpdate[]) =>
  updates.map((update) => update.scanning);

describe("createRescanner", () => {
  describe("a scan another process started", () => {
    const cli = record();
    const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

    async function observed() {
      const made = harness();

      made.scan.emitRun({ kind: "run", run: cli });
      made.scan.emitReport(describing(0));
      made.scan.emitReport(started("alpha"));
      await flush();

      return made;
    }

    it("shows the scan's rows and progress under the command-line heading", async () => {
      const { rescanner } = await observed();

      expect(rescanner.running()).toBe(true);
      expect(rescanner.external()).toBe(true);
      expect(rescanner.runState().running).toEqual(["alpha", "mut"]);
      expect(rescanner.runView().run?.id).toBe(cli.run_id);
    });

    it("clears the running line and the running state when the snapshot reports the run stopped", async () => {
      const { rescanner, snapshot, updates } = await observed();
      const held = snapshot.latest();

      if (held === null) {
        throw new Error("the snapshot holds no run");
      }

      snapshot.publish({ ...held, state: "running" });
      await flush();

      expect(rescanner.running()).toBe(true);
      expect(updates.at(-1)?.scanning).not.toBeNull();

      snapshot.publish({ ...held, state: "stopped" });
      await flush();

      expect(updates.at(-1)?.scanning).toBeNull();
      expect(rescanner.running()).toBe(false);
    });

    it.each(["finished", "failed", "stopped", "refused"] as const)(
      "clears the running line and the running state when the snapshot reports the run %s",
      async (ended) => {
        const { rescanner, snapshot, updates } = await observed();
        const held = snapshot.latest();

        if (held === null) {
          throw new Error("the snapshot holds no run");
        }

        snapshot.publish({ ...held, state: "running" });
        await flush();

        expect(rescanner.running()).toBe(true);

        snapshot.publish({ ...held, state: ended });
        await flush();

        expect(updates.at(-1)?.scanning).toBeNull();
        expect(rescanner.running()).toBe(false);
      },
    );

    it("takes no side-effecting branch for its lines", async () => {
      const { scan, posted, log, rescanner } = await observed();

      scan.emitReport(entry("sense", "alpha", "boom"));
      await flush();

      expect(scan.ran).toEqual([]);
      expect(posted.map((one) => one.text)).toEqual(["alpha failed: boom"]);
      expect(log).not.toContain("described");
      expect(rescanner.runState().failures).toEqual({ alpha: "boom" });
    });

    it("reads_no_scan_stream_line_for_a_sensor", async () => {
      const made = harness();
      const { scan, snapshot, rescanner, posted } = made;
      const diagnosis = { code: "no-coverage", line: "no report" };

      scan.emitRun({ kind: "run", run: cli });
      scan.emitReport(started("alpha"));
      await flush();

      const held = snapshot.latest();

      if (held === null) {
        throw new Error("the snapshot holds no run");
      }

      snapshot.publish({
        ...held,
        plugins: held.plugins.map((plugin) =>
          plugin.name === "alpha"
            ? {
                ...plugin,
                state: "failed",
                failure: { reason: "from the snapshot", diagnosis },
              }
            : plugin,
        ),
      });
      await flush();

      expect(posted.map((one) => one.text)).toEqual([
        "alpha failed: from the snapshot",
      ]);
      expect(rescanner.runState().failures).toEqual({
        alpha: "from the snapshot",
      });
      expect(rescanner.runState().diagnoses).toMatchObject({
        alpha: diagnosis,
      });
    });

    it("starting_a_run_goes_through_core_and_trusts_the_lock_for_a_refusal", async () => {
      const { rescanner, scan, lifecycle } = await observed();

      scan.result = { status: "refused", reason: "a scan is already running" };

      await rescanner.run();

      expect(scan.ran).toHaveLength(1);
      expect(lifecycle.map((one) => one.text)).toContain(
        "Scan refused - a scan is already running",
      );
      expect(rescanner.external()).toBe(true);
    });

    it("leaves Running and reloads the results once when the marker goes", async () => {
      const { rescanner, scan, log, updates } = await observed();

      scan.emitRun({
        kind: "run",
        run: record({
          phase: "finished",
          ended_at: "2026-11-10T09:01:00.000Z",
          exit: 0,
        }),
      });
      await flush();

      expect(rescanner.running()).toBe(false);
      expect(rescanner.runState().running).toEqual([]);
      expect(log.filter((one) => one === "sense")).toHaveLength(1);
      expect(log).toContain(`adopted:${ORIGIN.commit}`);
      expect(texts(updates).at(-1)).toBeNull();
    });

    it("ignores a repeated announcement of the same scan", async () => {
      const { scan, rescanner } = await observed();
      const before = rescanner.progress();

      scan.emitRun({ kind: "run", run: cli });
      await flush();

      expect(rescanner.progress()).toEqual(before);
    });

    it("gives a pre-phase failure none of an earlier run's progress", async () => {
      const earlier = fakeScan({
        defaults: { describe: false, sensors: true },
        steps: [extract, current, preflightOk, sensing(1), summary],
      });
      const made = harness(earlier);

      await made.rescanner.run();
      await flush();

      expect(made.rescanner.runView().progress.extract).not.toBe("pending");

      made.scan.emitRun({
        kind: "run",
        run: record({
          run_id: "refused-before-phase",
          phase: "failed",
          ended_at: "2026-11-10T09:02:00.000Z",
          exit: 1,
          failure: {
            sensor: "scan",
            suite: null,
            code: null,
            reason: "claude is not registered in .recognizer/config.yaml",
          },
        }),
      });
      await flush();

      const view = made.rescanner.runView();

      expect(view.run?.id).toBe("refused-before-phase");
      expect(view.progress.extract).toBe("pending");
    });

    it("stops through the port once for a command-line run", async () => {
      const { scan, rescanner } = await observed();

      await rescanner.stop();

      expect(scan.stopped).toBe(1);
    });
  });
});

const exited = (exit: number): Report => ({
  kind: "summary",
  exit,
  log: null,
});
const GAP = {
  id: "crap:python:sensors:environment",
  line: "coverage and pytest are not installed",
  needs: ["mut"],
};

const OUTSIDE = {
  ...GAP,
  id: "mutation:rust:root:cargo",
  line: "cargo-llvm-cov is not installed",
};

describe("the preflight flow", () => {
  const gapsResult = {
    status: "gaps" as const,
    gaps: [GAP, OUTSIDE],
  };
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

  describe("a refused open", () => {
    const cached: Loaded = {
      ...OK,
      scans: [{ file: "scan.python.json" } as never],
    };
    const refusalText = "2 problems: coverage and pytest are not installed";

    it("posts the warning when the cache is adopted", async () => {
      const made = harness(
        fakeScan({
          defaults: { describe: false, sensors: true },
          result: gapsResult,
        }),
        { load: () => cached },
      );

      await made.rescanner.run();

      expect(made.lifecycle.at(-1)).toEqual({
        kind: "warning",
        text: `Scan refused - ${refusalText}`,
      });
    });
  });

  it("hides an ended record the window opened with and shows a running one", async () => {
    const made = harness();

    made.scan.emitRun({
      kind: "run",
      run: record({
        phase: "finished",
        exit: 0,
        ended_at: "2026-11-10T09:01:00.000Z",
      }),
    });
    await flush();

    expect(made.rescanner.runView().adoptedAtOpen).toBe("run-1");

    made.scan.emitRun({ kind: "run", run: record({ run_id: "run-2" }) });
    await flush();

    expect(made.rescanner.runView().adoptedAtOpen).toBe("run-1");
    expect(made.rescanner.runView().run?.id).toBe("run-2");
  });
});

describe("one fold of the run record", () => {
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
  const BEGAN = "2026-11-10T09:00:00.000Z";
  const ENDED = "2026-11-10T09:01:30.000Z";
  const ask: Report = {
    kind: "confirmation-asked",
    ask: { modules: 3, model: "sonnet", inputTokens: 12000, costUsd: 9.5 },
  };
  const logged = summaryLogged;

  const sequences: Record<
    string,
    {
      lines: Report[];
      end: Partial<ScanRunRecord>;
      result: Parameters<typeof fakeScan>[0] extends infer O
        ? O extends { result?: infer R }
          ? R
          : never
        : never;
    }
  > = {
    "a finished run with a failed second sensor": {
      lines: [
        current,
        preflightOk,
        sensing(2),
        entry("sense", "alpha"),
        entry("sense", "beta", "slow"),
        logged(1),
      ],
      end: {
        phase: "failed",
        exit: 1,
        failure: { sensor: "beta", suite: null, code: null, reason: "slow" },
      },
      result: { status: "finished", exitCode: 1 },
    },
    "a run with a describe phase": {
      lines: [
        current,
        preflightOk,
        ask,
        { kind: "confirmation-answered", describe: true } as Report,
        describing(2),
        entry("describe", "a.py"),
        entry("describe", "b.py", "no"),
        sensing(1),
        entry("sense", "alpha"),
        logged(0),
      ],
      end: { phase: "finished", exit: 0 },
      result: { status: "finished", exitCode: 0 },
    },
  };

  const SENSORS = ["alpha", "beta"];
  const shown = (posted: MessageInput[]) =>
    posted.map((one) => ({
      kind: one.kind,
      text: one.text,
      action: one.action?.label,
    }));

  async function viaWindow(name: string) {
    const sequence = sequences[name] as (typeof sequences)[string];
    const scan = fakeScan({
      defaults: { describe: true, sensors: true },
      steps: sequence.lines,
      result: sequence.result,
      record: { started_at: BEGAN, ended_at: ENDED, ...sequence.end },
    });
    const made = harness(scan, { now: () => Date.parse(BEGAN) });

    await made.rescanner.run();
    await flush();

    return made;
  }

  async function viaCommandLine(name: string) {
    const sequence = sequences[name] as (typeof sequences)[string];
    const made = harness();
    const cli = record({
      run_id: "cli-run",
      started_by: "cli",
      started_at: BEGAN,
      sensors: SENSORS,
      describe: true,
      phase: "checking",
    });

    made.scan.emitRun({ kind: "run", run: cli });
    await flush();

    for (const one of sequence.lines) {
      made.scan.emitReport(one);

      if (one === preflightOk) {
        made.scan.emitRun({ kind: "run", run: { ...cli, phase: "running" } });
      }

      await flush();
    }

    made.scan.emitRun({
      kind: "run",
      run: { ...cli, ended_at: ENDED, ...sequence.end } as ScanRunRecord,
    });
    await flush();

    return made;
  }

  it.each(Object.keys(sequences))(
    "gives an app-started and a command-line scan the same effects: %s",
    async (name) => {
      const own = await viaWindow(name);
      const other = await viaCommandLine(name);
      const progressOf = (made: typeof own) => {
        const { sensing: _sensing, ...rest } = made.rescanner.progress();

        return rest;
      };

      expect(own.log.length).toBeGreaterThan(0);
      expect(own.lifecycle.length).toBeGreaterThan(0);
      expect(other.log).toEqual(own.log);
      expect(other.lifecycle).toEqual(own.lifecycle);
      expect(shown(other.posted)).toEqual(shown(own.posted));
      expect(other.rescanner.runState().failures).toEqual(
        own.rescanner.runState().failures,
      );
      expect(progressOf(other)).toEqual(progressOf(own));
      expect(other.rescanner.running()).toBe(own.rescanner.running());
    },
  );
  it("tells blocked its lifecycle message is posted for a failed command and a scan that ran nothing", async () => {
    const flags: (boolean | undefined)[] = [];
    const over = {
      blocked: (_text: string, posted?: boolean) => {
        flags.push(posted);
      },
    };

    await harness(
      fakeScan({ result: { status: "command-missing", hint: "install it" } }),
      over,
    ).rescanner.run();

    await harness(
      fakeScan({
        defaults: { describe: false, sensors: true },
        steps: [current, preflightOk, summary],
        record: { commit: null, ran: ["extract"] },
        result: { status: "finished", exitCode: 0 },
      }),
      over,
    ).rescanner.run();

    expect(flags).toEqual([true, true]);
  });

  it("calls blocked without the posted flag when settling the cache throws", async () => {
    const flags: (boolean | undefined)[] = [];

    const { rescanner } = harness(fakeScan(), {
      sense: async () => {
        throw new Error("sense broke");
      },
      blocked: (_text: string, posted?: boolean) => {
        flags.push(posted);
      },
    });

    await rescanner.run();

    expect(flags).toContain(undefined);
    expect(flags).not.toContain(true);
  });

  it("posts a command-missing result with no record once", async () => {
    const { lifecycle, rescanner } = harness(
      fakeScan({ result: { status: "command-missing", hint: "install it" } }),
    );

    await rescanner.run();

    expect(lifecycle.map((one) => one.text)).toEqual([
      "Scan failed - install it",
    ]);
  });

  it("posts one Scan failed for a failed result with a failed record", async () => {
    const scan = fakeScan({
      defaults: { describe: false, sensors: true },
      steps: [current, preflightOk, exited(1)],
      record: {
        failure: { sensor: "alpha", suite: null, code: null, reason: "boom" },
      },
      result: { status: "failed", exitCode: 1, stderr: "boom" },
    });
    const { lifecycle, rescanner } = harness(scan);

    await rescanner.run();

    expect(
      lifecycle.filter((one) => one.text.startsWith("Scan failed")),
    ).toEqual([{ kind: "error", text: "Scan failed - alpha: boom" }]);
  });

  it("withdraws only the extract message the failure names and keeps the other", async () => {
    const scan = fakeScan({
      defaults: { describe: false, sensors: true },
      steps: [
        { kind: "extract-planned", languages: ["alpha", "beta"] },
        entry("extract", "alpha", "boom"),
        entry("extract", "beta", "bust"),
        exited(1),
      ],
      record: {
        failure: { sensor: "beta", suite: null, code: null, reason: "bust" },
      },
      result: { status: "failed", exitCode: 1, stderr: "bust" },
    });
    const { log, lifecycle, rescanner } = harness(scan);

    await rescanner.run();

    expect(log).toContain("post:error:alpha failed: boom");
    expect(log).toContain("post:error:beta failed: bust");
    expect(log).toContain("withdraw:2");
    expect(log).not.toContain("withdraw:1");
    expect(
      lifecycle.filter((one) => one.text.startsWith("Scan failed")),
    ).toEqual([{ kind: "error", text: "Scan failed - beta: bust" }]);
  });

  it("withdraws the extract message whose reason the whole scan failure carries", async () => {
    const scan = fakeScan({
      defaults: { describe: false, sensors: true },
      steps: [
        { kind: "extract-planned", languages: ["alpha"] },
        entry("extract", "alpha", "boom"),
        exited(1),
      ],
      record: {
        failure: { sensor: "scan", suite: null, code: null, reason: "boom" },
      },
      result: { status: "failed", exitCode: 1, stderr: "boom" },
    });
    const { log, rescanner } = harness(scan);

    await rescanner.run();

    expect(log.filter((one) => one.startsWith("withdraw:"))).toHaveLength(1);
  });

  it("posts the refusal once whether Rust refused it or the record did", async () => {
    const rust = harness(
      fakeScan({
        defaults: { describe: false, sensors: true },
        result: { status: "gaps", gaps: [GAP] },
      }),
    );

    await rust.rescanner.run();

    const text =
      "Scan refused - 1 problem: coverage and pytest are not installed";

    expect(rust.lifecycle.map((one) => one.text)).toEqual([text]);

    const recorded = harness(
      fakeScan({
        defaults: { describe: false, sensors: true },
        steps: [exited(4)],
        result: { status: "gaps", gaps: [GAP] },
      }),
    );

    await recorded.rescanner.run();

    expect(
      recorded.lifecycle.filter((one) => one.text.startsWith("Scan refused")),
    ).toEqual([{ kind: "warning", text }]);
  });
});

describe("the outcome comes from the run record", () => {
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
  const ASKED = {
    sensors: ["alpha"],
    describe: true,
  };
  const idleRecord = (origin: "cli" | "app", over: Partial<ScanRunRecord>) =>
    record({
      run_id: `${origin}-idle`,
      started_by: origin,
      started_at: "2026-11-10T09:00:00.000Z",
      ended_at: "2026-11-10T09:00:05.000Z",
      ...ASKED,
      phase: "finished",
      exit: 0,
      commit: null,
      ran: ["extract", "describe"],
      ...over,
    });

  async function viaCommandLine(over: Partial<ScanRunRecord>) {
    const made = harness();
    const ended = idleRecord("cli", over);

    made.scan.emitRun({
      kind: "run",
      run: { ...ended, phase: "checking", exit: null, ended_at: null },
    });
    await flush();
    made.scan.emitRun({
      kind: "run",
      run: { ...ended, phase: "running", exit: null, ended_at: null },
    });
    await flush();
    made.scan.emitRun({ kind: "run", run: ended });
    await flush();

    return made;
  }

  async function viaWindow(over: Partial<ScanRunRecord>) {
    const made = harness(
      fakeScan({
        defaults: { describe: true, sensors: true },
        steps: [current, preflightOk, summary],
        record: { ...ASKED, ...over, commit: null },
        result: { status: "finished", exitCode: 0 },
      }),
    );

    await made.rescanner.run();
    await flush();

    return made;
  }

  it("shows the same blocked detail for an app-started and a command-line scan that ran nothing", async () => {
    const other = await viaCommandLine({ ran: ["extract", "describe"] });
    const own = await viaWindow({ ran: ["extract", "describe"] });
    const text = "sense did not run: the folder has no commit";

    const failures = (made: typeof own) =>
      made.lifecycle.filter((one) => one.text.startsWith("Scan failed"));

    expect(failures(other)).toHaveLength(1);
    expect(failures(other)).toEqual([
      { kind: "error", text: `Scan failed - ${text}` },
    ]);
    expect(failures(own)).toEqual(failures(other));
    expect(other.log.filter((one) => one.startsWith("blocked:"))).toEqual([
      `blocked:${text}`,
    ]);
    expect(own.log.filter((one) => one.startsWith("blocked:"))).toEqual(
      other.log.filter((one) => one.startsWith("blocked:")),
    );
    expect(other.log).not.toContain("described");
    expect(own.log).not.toContain("described");
    expect(other.posted).toEqual(own.posted);
  });

  it("names only the phases that did not run when others did", async () => {
    const other = await viaCommandLine({ ran: ["extract", "describe"] });

    expect(
      other.lifecycle
        .map((one) => one.text)
        .filter((one) => one.startsWith("Scan failed")),
    ).toEqual(["Scan failed - sense did not run: the folder has no commit"]);
  });

  const MESSAGE = "unknown sensor: nosuch\nuse one of: crap, mutation";
  const crash = {
    phase: "failed" as const,
    exit: 1,
    ran: null,
    failure: { sensor: "scan", suite: null, code: null, reason: MESSAGE },
  };
  const failures = (made: { lifecycle: { text: string }[] }) =>
    made.lifecycle
      .map((one) => one.text)
      .filter((one) => one.startsWith("Scan failed"));
  const _blocked = (made: { log: string[] }) =>
    made.log.filter((one) => one.startsWith("blocked:"));

  async function failedViaWindow(
    stderr: string,
    withRecord: boolean,
    reason = MESSAGE,
  ) {
    const made = harness(
      fakeScan({
        defaults: { describe: true, sensors: true },
        steps: [],
        records: withRecord,
        record: {
          ...ASKED,
          ...crash,
          failure: { sensor: "scan", suite: null, code: null, reason },
          commit: null,
        },
        result: { status: "failed", exitCode: 2, stderr },
      }),
    );

    await made.rescanner.run();
    await flush();

    return made;
  }

  it("shows the exit code when no record arrives and the child printed nothing", async () => {
    const made = await failedViaWindow("", false);

    expect(failures(made)).toEqual(["Scan failed - recognizer scan exited 2"]);
  });

  it("shows the carried stderr when no record arrives", async () => {
    const made = await failedViaWindow("bad flag\n", false);

    expect(failures(made)).toEqual(["Scan failed - bad flag"]);
  });
});

describe("replaying a previous finished run at open", () => {
  const NOT_WAITING = "no scan is waiting to be adopted";
  const previous = record({
    run_id: "prev",
    started_at: "2026-11-10T09:00:00.000Z",
    phase: "finished",
    exit: 0,
    ended_at: ENDED_AT,
    describe: false,
    ran: ["extract", "sense"],
    sensors: ["alpha"],
  });

  const adopts = (log: string[]) => log.filter((one) => one === "adopt");
  const blocked = (log: string[]) =>
    log.filter((one) => one.startsWith("blocked:"));

  function replay(scan: ReturnType<typeof fakeScan>, log: string[]) {
    log.push("replayed");
    scan.emitRun({ kind: "run", run: previous });
  }

  function opening() {
    const scan = fakeScan();
    let pending = false;
    let log: string[] = [];
    const real = scan.run.bind(scan);

    scan.run = async (plan) => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      pending = true;
      replay(scan, log);

      return real(plan);
    };

    const made = harness(scan, {
      registered: async () =>
        registeredWith([{ name: "alpha", display: "Alpha", runsTests: false }]),
      adopt: async () => {
        made.log.push("adopt");

        if (!pending) {
          throw new Error(NOT_WAITING);
        }

        pending = false;

        return ORIGIN;
      },
    });

    log = made.log;

    return { made };
  }

  it("adopts once when the replay lands during the open scan (record only)", async () => {
    const { made } = opening();

    await made.rescanner.run(null, OPEN_RUN);

    expect(adopts(made.log)).toHaveLength(1);
    expect(blocked(made.log)).toEqual([]);
    expect(made.log.filter((one) => one.startsWith("replace:"))).toHaveLength(
      1,
    );
  });
});

describe("attaching to a scan still running from before", () => {
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
  function cached() {
    const state = { drawn: 0 };
    const ports: Partial<RescanPorts<string>> = {
      load: () => ({ ...OK, scans: [{ file: "scan.python.json" } as never] }),
      adopted: () => {
        state.drawn += 1;
      },
      hasExplorer: () => state.drawn > 0,
    };

    return { state, ports };
  }

  function attaching(
    over: Partial<RescanPorts<string>> = {},
    before: (scan: ReturnType<typeof fakeScan>) => void = () => {},
  ) {
    const scan = fakeScan({ records: false });
    const made = harness(scan, over);
    let calls = 0;

    scan.run = async () => {
      calls += 1;
      scan.emitRun({
        kind: "run",
        run: record({ run_id: "earlier", started_by: "app" }),
      });
      before(scan);
      await flush();

      return { status: "attached" };
    };

    return { ...made, scan, calls: () => calls };
  }

  it("attaches to a live run on open and hands a later start to core, which attaches again", async () => {
    const made = attaching();

    await made.rescanner.run(null, OPEN_RUN);
    await flush();

    expect(made.rescanner.runView().run?.state).toBe("running");
    expect(made.rescanner.runView().run?.id).toBe("earlier");
    expect(made.rescanner.external()).toBe(true);
    expect(made.calls()).toBe(1);

    await made.rescanner.run();

    expect(made.calls()).toBe(2);
    expect(made.log.some((one) => one.startsWith("blocked:"))).toBe(false);
    expect(made.posted).toEqual([]);
    expect(made.lifecycle.map((one) => one.kind)).toEqual(["info"]);
  });

  it("Stop on an attached run calls the port stop and settles when the record ends", async () => {
    const made = attaching(cached().ports);

    await made.rescanner.run(null, OPEN_RUN);
    await flush();
    await made.rescanner.stop();

    expect(made.scan.stopped).toBe(1);

    made.scan.emitRun({
      kind: "run",
      run: record({
        run_id: "earlier",
        started_by: "app",
        phase: "stopped",
        ended_at: "2026-11-10T09:00:05.000Z",
      }),
    });
    await flush();

    expect(made.rescanner.external()).toBe(false);
    expect(made.log.filter((one) => one === "settled")).toHaveLength(2);
  });

  it("an attached run that ended while the result was in flight is ended once", async () => {
    const drawing = cached();
    const made = attaching(drawing.ports, (scan) =>
      scan.emitRun({
        kind: "run",
        run: record({
          run_id: "earlier",
          started_by: "app",
          phase: "finished",
          exit: 0,
          ended_at: "2026-11-10T09:00:05.000Z",
          ran: ["extract"],
        }),
      }),
    );

    await made.rescanner.run(null, OPEN_RUN);
    await flush();

    expect(made.rescanner.external()).toBe(false);
    expect(drawing.state.drawn).toBe(1);
  });

  it("an attached open with no cache holds the gate until the run ends", async () => {
    const made = attaching();

    await made.rescanner.run(null, OPEN_RUN);
    await flush();

    expect(made.log).toContain("attached");
    expect(made.log).not.toContain("settled");

    made.scan.emitRun({
      kind: "run",
      run: record({
        run_id: "earlier",
        started_by: "app",
        phase: "stopped",
        ended_at: "2026-11-10T09:00:05.000Z",
      }),
    });
    await flush();

    expect(made.log).toContain("settled");
  });

  it("an attached open with a cache draws the explorer from it", async () => {
    const drawing = cached();
    const made = attaching(drawing.ports);

    await made.rescanner.run(null, OPEN_RUN);
    await flush();

    expect(drawing.state.drawn).toBe(1);
    expect(made.log).not.toContain("attached");
  });
});

describe("the opening scan's timing from the snapshot", () => {
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

  it("shows a language's total and the awake duration core recorded for its run", async () => {
    let clock = 1000;
    const scan = fakeScan();
    const made = harness(scan, {
      snapshot: fakeRunSnapshot(scan, () => clock),
    });
    const cli = record({ run_id: "timed", describe: false, sensors: [] });

    made.scan.emitRun({ kind: "run", run: cli });
    await flush();
    made.scan.emitReport({ kind: "extract-planned", languages: ["python"] });
    await flush();

    expect(made.rescanner.progress().extractRuns).toEqual({});

    clock = 2000;
    made.scan.emitReport({
      kind: "plugin-started",
      name: "python",
      progress: { done: 0, total: 40, unit: "files" },
      phase: "extract",
    });
    await flush();

    clock = 5000;
    made.scan.emitReport({
      kind: "plugin-progress",
      name: "python",
      progress: { done: 10, total: 40, unit: "files" },
      phase: "extract",
    });
    await flush();

    expect(made.rescanner.progress().extractRuns).toEqual({
      python: { total: 40, durationMs: null },
    });

    clock = 9000;
    made.scan.emitReport({
      kind: "plugin-ended",
      name: "python",
      state: "finished",
      phase: "extract",
    });
    await flush();

    expect(made.rescanner.progress().extractRuns).toEqual({
      python: { total: 40, durationMs: 7000 },
    });
  });

  it("shows a language the registered sensors do not know", async () => {
    const made = harness();

    made.scan.emitRun({
      kind: "run",
      run: record({ run_id: "unknown", describe: false, sensors: [] }),
    });
    await flush();
    made.scan.emitReport({ kind: "extract-planned", languages: ["cobol"] });
    await flush();

    expect(made.rescanner.progress().languages).toEqual(["cobol"]);
  });

  it("answerDescribe with no ask does nothing and with an ask calls the port once", async () => {
    const made = harness();

    made.scan.emitRun({
      kind: "run",
      run: record({ run_id: "asking", sensors: [] }),
    });
    await flush();
    await made.rescanner.answerDescribe(true);

    expect(made.scan.answers).toEqual([]);

    made.scan.emitReport({
      kind: "confirmation-asked",
      ask: { modules: 2, model: "m", inputTokens: 10, costUsd: null },
    });
    await flush();
    await made.rescanner.answerDescribe(true);

    expect(made.scan.answers).toEqual([true]);
  });
});
