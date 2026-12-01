import { describe, expect, it } from "vitest";
import {
  type PendingStart,
  type PluginRunView,
  type RunView,
  workOf,
} from "../../src/index.js";

function plugin(
  name: string,
  phase: PluginRunView["phase"],
  state: PluginRunView["state"],
): PluginRunView {
  return {
    name,
    phase,
    state,
    progress: null,
    stage: null,
    estimateMs: null,
    effectiveEstimate: null,
    failure: null,
    tally: null,
    durationMs: null,
  };
}

function view(state: RunView["state"], plugins: PluginRunView[]): RunView {
  return {
    id: "run-1",
    startedBy: "app",
    startedAt: "2026-11-24T10:00:00.000Z",
    scope: { kind: "working-tree" },
    sensors: [],
    describe: false,
    suites: {},
    state,
    endedAt: null,
    exit: null,
    gaps: [],
    failure: null,
    ran: null,
    plugins,
    remaining: null,
    confirmation: null,
    describeHalt: null,
    structure: null,
    logPath: null,
  };
}

const PENDING: PendingStart = {
  analysis: true,
  describe: true,
  sense: ["crap", "lint"],
  planned: null,
};

describe("workOf", () => {
  it("lists a pending start alone in plan order", () => {
    const work = workOf(null, false, PENDING);

    expect(work.running).toEqual(["structure", "describe", "crap", "lint"]);
    expect(work.started).toBeNull();
  });

  it("lists an active run with none started", () => {
    const work = workOf(
      view("checking", [
        plugin("describe", "describe", "queued"),
        plugin("crap", "sense", "queued"),
      ]),
      true,
      null,
    );

    expect(work.running).toEqual(["structure", "describe", "crap"]);
    expect(work.started).toBeNull();
  });

  it("moves started to the next sense plugin when the first ends", () => {
    const run = (first: PluginRunView["state"]) =>
      view("running", [
        plugin("crap", "sense", first),
        plugin("lint", "sense", first === "running" ? "queued" : "running"),
      ]);

    const during = workOf(run("running"), false, null);

    expect(during.running).toEqual(["crap", "lint"]);
    expect(during.started).toBe("crap");

    const after = workOf(
      view("running", [
        plugin("crap", "sense", "finished"),
        plugin("lint", "sense", "queued"),
      ]),
      false,
      null,
    );

    expect(after.running).toEqual(["lint"]);
    expect(after.started).toBe("lint");
  });

  it("moves started to structure when the describe plugin ends with analysis listed", () => {
    const work = workOf(
      view("running", [
        plugin("describe", "describe", "finished"),
        plugin("crap", "sense", "queued"),
      ]),
      true,
      null,
    );

    expect(work.running).toEqual(["structure", "crap"]);
    expect(work.started).toBe("structure");
  });

  it("reports an ended run as running nothing", () => {
    const work = workOf(
      view("finished", [plugin("crap", "sense", "finished")]),
      true,
      null,
    );

    expect(work).toEqual({ running: [], started: null });
  });

  it("lets the active run win over a pending start", () => {
    const work = workOf(
      view("running", [plugin("crap", "sense", "running")]),
      false,
      PENDING,
    );

    expect(work.running).toEqual(["crap"]);
    expect(work.started).toBe("crap");
  });

  it("reports the pending start while an ended run is held", () => {
    const work = workOf(
      view("finished", [plugin("crap", "sense", "finished")]),
      false,
      PENDING,
    );

    expect(work.running).toEqual(["structure", "describe", "crap", "lint"]);
  });

  it("skips extract plugins", () => {
    const work = workOf(
      view("running", [
        plugin("python", "extract", "running"),
        plugin("crap", "sense", "queued"),
      ]),
      false,
      null,
    );

    expect(work.running).toEqual(["crap"]);
    expect(work.started).toBeNull();
  });

  it("empties running when the last plugin ends, leaving structure under analysis", () => {
    const ended = [plugin("crap", "sense", "finished")];

    expect(workOf(view("running", ended), false, null)).toEqual({
      running: [],
      started: null,
    });

    const withAnalysis = workOf(view("running", ended), true, null);

    expect(withAnalysis.running).toEqual(["structure"]);
    expect(withAnalysis.started).toBe("structure");
  });
});
