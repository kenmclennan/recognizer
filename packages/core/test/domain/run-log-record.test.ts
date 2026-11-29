import { describe, expect, it } from "vitest";
import {
  askerOf,
  boundStderr,
  entryFrom,
  finishedRecord,
  phasedRecord,
  type RunEntry,
  runningRecord,
  STDERR_LIMIT,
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
    expect(boundStderr("oops\n\n")).toEqual({
      stderr: "oops",
      truncated: false,
    });
  });

  it("keeps exactly the limit whole", () => {
    const text = "x".repeat(STDERR_LIMIT);

    expect(boundStderr(text)).toEqual({ stderr: text, truncated: false });
  });

  it("cuts one character over the limit to its tail", () => {
    const result = boundStderr(`a${"b".repeat(STDERR_LIMIT)}`);

    expect(result.truncated).toBe(true);
    expect(result.stderr).toBe("b".repeat(STDERR_LIMIT));
  });
});

describe("askerOf", () => {
  it("takes --by, then USER, then LOGNAME, then unknown", () => {
    expect(askerOf("Claude", "u", undefined)).toBe("Claude");
    expect(askerOf(undefined, "u", "l")).toBe("u");
    expect(askerOf(undefined, undefined, "l")).toBe("l");
    expect(askerOf(undefined, "", "l")).toBe("l");
    expect(askerOf(undefined, undefined, undefined)).toBe("unknown");
  });

  it("cuts a long --by to 64 characters", () => {
    expect(askerOf("n".repeat(100), undefined, undefined)).toHaveLength(64);
  });
});

describe("entryFrom", () => {
  it("is ok when there is no reason", () => {
    expect(entryFrom("a", timing).outcome).toBe("ok");
  });

  it("is failed with a reason", () => {
    const made = entryFrom("a", { ...timing, reason: "boom" });

    expect(made).toMatchObject({ outcome: "failed", reason: "boom" });
  });

  it("is stopped with a reason and the stopped flag", () => {
    expect(
      entryFrom("a", { ...timing, reason: "boom", stopped: true }).outcome,
    ).toBe("stopped");
  });

  it("marks truncated stderr", () => {
    const made = entryFrom("a", {
      ...timing,
      stderr: "x".repeat(STDERR_LIMIT + 1),
    });

    expect(made.stderr_truncated).toBe(true);
    expect(made.stderr).toHaveLength(STDERR_LIMIT);
    expect(entryFrom("a", timing)).not.toHaveProperty("stderr_truncated");
  });

  it("omits empty suites and incomplete false", () => {
    const made = entryFrom("a", { ...timing, suites: [], incomplete: false });

    expect(made).not.toHaveProperty("suites");
    expect(made).not.toHaveProperty("incomplete");
  });

  it("keeps the optional facts it is given", () => {
    const made = entryFrom("a", {
      ...timing,
      modules: 2,
      fixed_ms: 3,
      incomplete: true,
      work: { unit: "u", performed: 1 },
      suites: [{ name: "s", duration_ms: 1 }],
    });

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
    const made = entryFrom("a", { ...timing, reason: "x", diagnosis });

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
      finishedRecord({ ...base, entries: [entry()], stopped: true }),
    ).toMatchObject({ outcome: "stopped", exit: 1 });
  });

  it("is failed when crashed", () => {
    expect(
      finishedRecord({ ...base, entries: [entry()], crashed: true }),
    ).toMatchObject({ outcome: "failed", exit: 1 });
  });

  it("is failed when a later entry fails after an earlier ok", () => {
    expect(
      finishedRecord({ ...base, entries: [entry(), entry("failed")] }),
    ).toMatchObject({ outcome: "failed", exit: 1 });
  });

  it("is ok otherwise and stamps both times", () => {
    expect(finishedRecord({ ...base, entries: [entry()] })).toMatchObject({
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
      runningRecord({
        kind: "sense",
        startedAt: START,
        by: "ken",
        arguments: [],
        entries: [],
      }),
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
    expect(phasedRecord({ ...base, finishedAt: null })).toMatchObject({
      outcome: "running",
      exit: 0,
      finished: null,
    });
  });

  it("is stopped when stopped", () => {
    expect(phasedRecord({ ...base, stopped: true })).toMatchObject({
      outcome: "stopped",
      exit: 1,
    });
  });

  it("is failed when refused", () => {
    expect(phasedRecord({ ...base, refused: true })).toMatchObject({
      outcome: "failed",
      exit: 1,
    });
  });

  it("is failed when any phase has a failed entry", () => {
    expect(
      phasedRecord({
        ...base,
        phases: [
          { phase: "extract", entries: [entry()] },
          { phase: "sense", entries: [entry("failed")] },
        ],
      }),
    ).toMatchObject({ outcome: "failed", exit: 1 });
  });

  it("is ok otherwise", () => {
    expect(phasedRecord(base)).toMatchObject({ outcome: "ok", exit: 0 });
  });

  it("writes run_id, skipped and analysis_ms only when given, in order", () => {
    const bare = phasedRecord(base);

    expect(bare).not.toHaveProperty("run_id");
    expect(bare).not.toHaveProperty("skipped");
    expect(bare).not.toHaveProperty("analysis_ms");

    const full = phasedRecord({
      ...base,
      runId: "r",
      analysisMs: 4,
      skipped: [{ phase: "sense", reason: "none" }],
    });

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
      "analysis_ms",
    ]);
  });
});
