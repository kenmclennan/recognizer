import { describe, expect, it } from "vitest";
import {
  type RunEntry,
  RunHistory,
  type RunKind,
  type RunRecord,
} from "../../src/index.js";

const STARTED = "2026-11-02T09:00:00.000Z";
const FINISHED = "2026-11-02T09:00:05.000Z";
const FINISHED_MS = Date.parse(FINISHED);
const DIAGNOSIS = { code: "tests-failed", line: "3 tests failed." };

function entry(
  name: string,
  outcome: "ok" | "failed",
  extra: Partial<RunEntry> = {},
): RunEntry {
  return {
    name,
    command: ["x"],
    status: outcome === "ok" ? 0 : 1,
    outcome,
    duration_ms: 1,
    stderr: "",
    ...extra,
  };
}

function failed(name: string, extra: Partial<RunEntry> = {}): RunEntry {
  return entry(name, "failed", {
    reason: "tests failed",
    diagnosis: DIAGNOSIS,
    ...extra,
  });
}

function record(kind: RunKind, over: Partial<RunRecord> = {}): RunRecord {
  return {
    log_version: 1,
    kind,
    started: STARTED,
    finished: FINISHED,
    by: "ken",
    arguments: [],
    outcome: "ok",
    exit: 0,
    ...over,
  };
}

function scan(
  entries: RunEntry[],
  over: Partial<RunRecord> = {},
  phase: "sense" | "measure" = "sense",
): RunRecord {
  return record("scan", { phases: [{ phase, entries }], ...over });
}

describe("RunHistory", () => {
  it("latestRefusal reads the newest failed sense entry newer than since with its reason and diagnosis", () => {
    const history = new RunHistory([scan([failed("crap")])]);

    expect(history.latestRefusal("crap", FINISHED_MS - 1000)).toEqual({
      reason: "tests failed",
      diagnosis: DIAGNOSIS,
      at: FINISHED_MS,
    });
  });

  it("latestRefusal gives none when since equals the record's time and a refusal one millisecond earlier", () => {
    const history = new RunHistory([scan([failed("crap")])]);

    expect(history.latestRefusal("crap", FINISHED_MS)).toBeNull();
    expect(history.latestRefusal("crap", FINISHED_MS - 1)?.at).toBe(
      FINISHED_MS,
    );
  });

  it("latestRefusal gives a refusal when since is null and uses started for a running record", () => {
    const history = new RunHistory([
      scan([entry("crap", "failed")], { finished: null, outcome: "running" }),
    ]);

    expect(history.latestRefusal("crap", null)).toEqual({
      reason: "failed",
      at: Date.parse(STARTED),
    });
  });

  it("latestRefusal stops at the newest record holding the sensor when its time does not parse", () => {
    const older = scan([failed("crap")]);
    const unreadable = scan([failed("crap")], {
      started: "not a time",
      finished: null,
    });

    expect(
      new RunHistory([unreadable, older]).latestRefusal("crap", null),
    ).toBeNull();
    expect(new RunHistory([older]).latestRefusal("crap", null)).not.toBeNull();
  });

  it("latestRefusal reads a sense record's entries and ignores a describe record and a non-sense phase", () => {
    const sense = record("sense", { entries: [failed("crap")] });
    const measure = scan([failed("crap")], {}, "measure");
    const describeRecord = record("describe", { entries: [failed("crap")] });

    expect(new RunHistory([sense]).latestRefusal("crap", null)).not.toBeNull();
    expect(
      new RunHistory([measure, describeRecord]).latestRefusal("crap", null),
    ).toBeNull();
  });

  it("latestRefusal gives none when the newest entry is ok and falls through a record that lacks the sensor", () => {
    const older = scan([failed("crap")]);

    expect(
      new RunHistory([scan([entry("crap", "ok")]), older]).latestRefusal(
        "crap",
        null,
      ),
    ).toBeNull();
    expect(
      new RunHistory([scan([entry("mutation", "ok")]), older]).latestRefusal(
        "crap",
        null,
      ),
    ).not.toBeNull();
  });

  it("refusals keys only the refused names among refused, ok and absent sensors", () => {
    const history = new RunHistory([
      scan([failed("crap"), entry("duplication", "ok")]),
    ]);

    expect(
      Object.keys(
        history.refusals(["crap", "duplication", "mutation"], () => null),
      ),
    ).toEqual(["crap"]);
  });
});
