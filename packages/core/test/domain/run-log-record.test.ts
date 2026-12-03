import { describe, expect, it } from "vitest";
import {
  BoundedText,
  RunAsker,
  type RunEntry,
  RunRecords,
  STDERR_LIMIT,
  TimedEntry,
} from "../../src/index.js";

const START = Date.parse("2026-11-02T09:30:00.120Z");
const END = Date.parse("2026-11-02T09:30:01.000Z");

function entry(outcome: RunEntry["outcome"] = "ok"): RunEntry {
  return {
    name: "python",
    command: ["extract-tool"],
    status: 0,
    outcome,
    duration_ms: 5,
    stderr: "",
  };
}

const timing = {
  command: ["x"],
  status: 0,
  stderr: "",
  duration_ms: 1,
};

describe("boundStderr", () => {
  it("trims trailing whitespace and keeps a short stderr whole", () => {
    expect(BoundedText.of("oops\n\n").stderr()).toEqual({
      stderr: "oops",
      truncated: false,
    });
  });

  it("keeps exactly the limit whole", () => {
    const text = "x".repeat(STDERR_LIMIT);

    expect(BoundedText.of(text).stderr()).toEqual({
      stderr: text,
      truncated: false,
    });
  });

  it("cuts one character over the limit to its tail", () => {
    const result = BoundedText.of(`a${"b".repeat(STDERR_LIMIT)}`).stderr();

    expect(result.truncated).toBe(true);
    expect(result.stderr).toBe("b".repeat(STDERR_LIMIT));
  });
});

describe("askerOf", () => {
  it("takes --by, then USER, then LOGNAME, then unknown", () => {
    expect(RunAsker.of("Claude", "u", undefined).name()).toBe("Claude");
    expect(RunAsker.of(undefined, "u", "l").name()).toBe("u");
    expect(RunAsker.of(undefined, undefined, "l").name()).toBe("l");
    expect(RunAsker.of(undefined, "", "l").name()).toBe("l");
    expect(RunAsker.of(undefined, undefined, undefined).name()).toBe("unknown");
  });

  it("cuts a long --by to 64 characters", () => {
    expect(
      RunAsker.of("n".repeat(100), undefined, undefined).name(),
    ).toHaveLength(64);
  });
});

describe("entryFrom", () => {
  it("is ok when there is no reason", () => {
    expect(TimedEntry.of("a", timing).entry().outcome).toBe("ok");
  });

  it("is failed with a reason", () => {
    const made = TimedEntry.of("a", { ...timing, reason: "boom" }).entry();

    expect(made).toMatchObject({ outcome: "failed", reason: "boom" });
  });

  it("is stopped with a reason and the stopped flag", () => {
    expect(
      TimedEntry.of("a", { ...timing, reason: "boom", stopped: true }).entry()
        .outcome,
    ).toBe("stopped");
  });

  it("marks truncated stderr", () => {
    const made = TimedEntry.of("a", {
      ...timing,
      stderr: "x".repeat(STDERR_LIMIT + 1),
    }).entry();

    expect(made.stderr_truncated).toBe(true);
    expect(made.stderr).toHaveLength(STDERR_LIMIT);
    expect(TimedEntry.of("a", timing).entry()).not.toHaveProperty(
      "stderr_truncated",
    );
  });

  it("omits empty suites and incomplete false", () => {
    const made = TimedEntry.of("a", {
      ...timing,
      suites: [],
      incomplete: false,
    }).entry();

    expect(made).not.toHaveProperty("suites");
    expect(made).not.toHaveProperty("incomplete");
  });

  it("keeps the optional facts it is given", () => {
    const made = TimedEntry.of("a", {
      ...timing,
      modules: 2,
      fixed_ms: 3,
      incomplete: true,
      work: { unit: "u", performed: 1 },
      suites: [{ name: "s", duration_ms: 1 }],
    }).entry();

    expect(made).toMatchObject({
      modules: 2,
      fixed_ms: 3,
      incomplete: true,
      work: { unit: "u", performed: 1 },
      suites: [{ name: "s", duration_ms: 1 }],
    });
  });

  it("keeps the diagnosis as given", () => {
    const diagnosis = {
      code: "tests-failed",
      line: "tests failed",
      failing: { count: 1, names: ["a"] },
    };
    const made = TimedEntry.of("a", {
      ...timing,
      reason: "x",
      diagnosis,
    }).entry();

    expect(made.diagnosis).toBeDefined();
    expect(made.diagnosis).toEqual(diagnosis);
  });
});

describe("finishedRecord", () => {
  const base = {
    kind: "describe" as const,
    startedAt: START,
    finishedAt: END,
    by: "ken",
    arguments: ["describe"],
  };

  it("is stopped with exit 1 when stopped", () => {
    expect(
      RunRecords.finished({ ...base, entries: [entry()], stopped: true })
        .record,
    ).toMatchObject({ outcome: "stopped", exit: 1 });
  });

  it("is failed when crashed", () => {
    expect(
      RunRecords.finished({ ...base, entries: [entry()], crashed: true })
        .record,
    ).toMatchObject({ outcome: "failed", exit: 1 });
  });

  it("is failed when a later entry fails after an earlier ok", () => {
    expect(
      RunRecords.finished({
        ...base,
        entries: [entry(), entry("failed")],
      }).record,
    ).toMatchObject({ outcome: "failed", exit: 1 });
  });

  it("is ok otherwise and stamps both times", () => {
    expect(
      RunRecords.finished({ ...base, entries: [entry()] }).record,
    ).toMatchObject({
      log_version: 1,
      outcome: "ok",
      exit: 0,
      started: "2026-11-02T09:30:00.120Z",
      finished: "2026-11-02T09:30:01.000Z",
    });
  });
});

describe("runningRecord", () => {
  it("is running with no finish stamp", () => {
    expect(
      RunRecords.running({
        kind: "sense",
        startedAt: START,
        by: "ken",
        arguments: [],
        entries: [],
      }).record,
    ).toMatchObject({ outcome: "running", exit: 0, finished: null });
  });
});

describe("phasedRecord", () => {
  const base = {
    startedAt: START,
    finishedAt: END as number | null,
    by: "ken",
    arguments: ["scan"],
    phases: [{ phase: "extract" as const, entries: [entry()] }],
    skipped: [],
  };

  it("is running when finishedAt is null", () => {
    expect(
      RunRecords.phased({ ...base, finishedAt: null }).record,
    ).toMatchObject({
      outcome: "running",
      exit: 0,
      finished: null,
    });
  });

  it("is stopped when stopped", () => {
    expect(RunRecords.phased({ ...base, stopped: true }).record).toMatchObject({
      outcome: "stopped",
      exit: 1,
    });
  });

  it("is failed when refused", () => {
    expect(RunRecords.phased({ ...base, refused: true }).record).toMatchObject({
      outcome: "failed",
      exit: 1,
    });
  });

  it("is failed when any phase has a failed entry", () => {
    expect(
      RunRecords.phased({
        ...base,
        phases: [
          { phase: "extract", entries: [entry()] },
          { phase: "sense", entries: [entry("failed")] },
        ],
      }).record,
    ).toMatchObject({ outcome: "failed", exit: 1 });
  });

  it("is ok otherwise", () => {
    expect(RunRecords.phased(base).record).toMatchObject({
      outcome: "ok",
      exit: 0,
    });
  });

  it("writes run_id and skipped only when given, in order", () => {
    const bare = RunRecords.phased(base).record;

    expect(bare).not.toHaveProperty("run_id");
    expect(bare).not.toHaveProperty("skipped");

    const full = RunRecords.phased({
      ...base,
      runId: "r",
      skipped: [{ phase: "sense", reason: "none" }],
    }).record;

    expect(Object.keys(full)).toEqual([
      "log_version",
      "kind",
      "started",
      "finished",
      "by",
      "run_id",
      "arguments",
      "outcome",
      "exit",
      "phases",
      "skipped",
    ]);
  });
});
