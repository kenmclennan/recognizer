import { describe, expect, it } from "vitest";
import {
  outcomesAfter,
  type PluginEnd,
  type PluginOutcome,
  type PluginRunView,
  pluginEndOf,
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
  return pluginEndOf(run.plugins[0] as PluginRunView, run);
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
    const next = outcomesAfter(held, before, after, 42);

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

    expect(outcomesAfter({}, null, withExtract, 1)).toEqual({});

    const ended = view(
      apply(begun("run-2"), STARTED, {
        kind: "plugin-ended",
        name: "crap",
        state: "failed",
        failure: { reason: "it broke", diagnosis: null },
      }),
    );

    expect(Object.keys(outcomesAfter({}, withExtract, ended, 1))).toEqual([
      "crap",
    ]);
  });
});
