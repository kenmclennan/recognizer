import { describe, expect, it } from "vitest";
import {
  type PluginEnd,
  PluginLifecycle,
  type PluginOutcome,
  PluginOutcomes,
  type PluginPhase,
  type PluginRunState,
  type PluginRunView,
  Run,
  type RunReport,
  type RunView,
} from "../../src/index.js";

function begun(id = "run-1"): Run {
  return Run.begin({
    id,
    startedBy: "cli",
    startedAt: "2026-11-24T10:00:00.000Z",
    scope: { kind: "working-tree" },
    choices: { sensors: ["crap", "lint"], describe: false, suites: {} },
  }).apply({ kind: "running" });
}

function apply(run: Run, ...reports: RunReport[]): Run {
  return reports.reduce((one, report) => one.apply(report), run);
}

function view(run: Run): RunView {
  return run.view();
}

function ended(run: RunView): PluginEnd {
  return PluginLifecycle.of(run.plugins[0] as PluginRunView).endIn(run);
}

const STARTED: RunReport = {
  kind: "plugin-started",
  name: "crap",
  progress: null,
};

describe("plugin outcome", () => {
  it("a failed sense plugin ends failed, a finished one ok and a stopped one stopped", () => {
    const failed = view(
      apply(begun(), STARTED, {
        kind: "plugin-ended",
        name: "crap",
        state: "failed",
        failure: { reason: "it broke", diagnosis: null },
      }),
    );
    const finished = view(
      apply(begun(), STARTED, {
        kind: "plugin-ended",
        name: "crap",
        state: "finished",
      }),
    );
    const stopped = view(
      apply(begun(), STARTED, {
        kind: "plugin-ended",
        name: "crap",
        state: "stopped",
      }),
    );

    expect(ended(failed)).toBe("failed");
    expect(ended(finished)).toBe("ok");
    expect(ended(stopped)).toBe("stopped");
  });

  it("records a failure with its reason, and diagnosis, and does not mutate held", () => {
    const held: Record<string, PluginOutcome> = {};
    const before = view(apply(begun(), STARTED));
    const after = view(
      apply(begun(), STARTED, {
        kind: "plugin-ended",
        name: "crap",
        state: "failed",
        failure: { reason: "it broke", diagnosis: null },
      }),
    );
    const next = PluginOutcomes.of(held).after(before, after, 42);

    expect(next.crap).toEqual({
      failure: { reason: "it broke", diagnosis: null },
      finishedAt: 42,
    });
    expect(held).toEqual({});
  });

  it("records nothing when before is null or another run, and skips extract plugins", () => {
    const run = apply(
      begun(),
      { kind: "extract-planned", languages: ["python"] },
      {
        kind: "plugin-ended",
        name: "python",
        phase: "extract",
        state: "failed",
        failure: { reason: "it broke", diagnosis: null },
      },
    );
    const withExtract = view(run);

    expect(PluginOutcomes.of({}).after(null, withExtract, 1)).toEqual({});

    const ended = view(
      apply(begun("run-2"), STARTED, {
        kind: "plugin-ended",
        name: "crap",
        state: "failed",
        failure: { reason: "it broke", diagnosis: null },
      }),
    );

    expect(
      Object.keys(PluginOutcomes.of({}).after(withExtract, ended, 1)),
    ).toEqual(["crap"]);
  });
});

function plugin(
  state: PluginRunState,
  more: Partial<PluginRunView> = {},
  phase: PluginPhase = "sense",
): PluginRunView {
  return {
    name: "crap",
    phase,
    state,
    progress: null,
    stage: null,
    estimateMs: null,
    effectiveEstimate: null,
    failure: null,
    tally: null,
    durationMs: null,
    ...more,
  };
}

const STAGE = { name: "build", index: 1, of: 3 };

const FIRST_FAILURE = {
  ok: 1,
  failed: 1,
  firstFailure: { item: "a.ts", reason: "timed out" },
};

describe("plugin lifecycle", () => {
  it("pluginBegan: running, finished and failed have begun and queued has not", () => {
    expect(PluginLifecycle.of(plugin("running")).began()).toBe(true);
    expect(PluginLifecycle.of(plugin("finished")).began()).toBe(true);
    expect(PluginLifecycle.of(plugin("failed")).began()).toBe(true);
    expect(PluginLifecycle.of(plugin("queued")).began()).toBe(false);
  });

  it("pluginBegan: a stopped plugin has begun only with progress or a stage", () => {
    expect(
      PluginLifecycle.of(
        plugin("stopped", { progress: { done: 1, total: 2, unit: "files" } }),
      ).began(),
    ).toBe(true);
    expect(
      PluginLifecycle.of(plugin("stopped", { stage: STAGE })).began(),
    ).toBe(true);
    expect(PluginLifecycle.of(plugin("stopped")).began()).toBe(false);
  });

  it("pluginEnded: finished, failed and stopped have ended and running has not", () => {
    expect(PluginLifecycle.of(plugin("finished")).ended()).toBe(true);
    expect(PluginLifecycle.of(plugin("failed")).ended()).toBe(true);
    expect(PluginLifecycle.of(plugin("stopped")).ended()).toBe(true);
    expect(PluginLifecycle.of(plugin("running")).ended()).toBe(false);
  });

  it("pluginFailureReason: a describe plugin falls back to its first failed file, then failed", () => {
    expect(
      PluginLifecycle.of(
        plugin(
          "failed",
          {
            failure: { reason: "no model", diagnosis: null },
            tally: FIRST_FAILURE,
          },
          "describe",
        ),
      ).failureReason(),
    ).toBe("no model");
    expect(
      PluginLifecycle.of(
        plugin("stopped", { tally: FIRST_FAILURE }, "describe"),
      ).failureReason(),
    ).toBe("timed out");
    expect(
      PluginLifecycle.of(plugin("failed", {}, "describe")).failureReason(),
    ).toBe("failed");
  });

  it("pluginFailureReason: a sense plugin ignores its tally", () => {
    expect(
      PluginLifecycle.of(
        plugin("failed", { tally: FIRST_FAILURE }, "sense"),
      ).failureReason(),
    ).toBe("failed");
  });
});
