import { describe, expect, it } from "vitest";
import {
  type PendingStart,
  type PluginRunView,
  RunningWorkRules,
  type RunView,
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
    startedFrom: null,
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
  describe: true,
  sense: ["structure", "crap", "lint"],
  planned: null,
  window: null,
};

describe("workOf", () => {
  it("lists a pending start alone in plan order", () => {
    const work = RunningWorkRules.of(null, PENDING).work();

    expect(work.running).toEqual(["describe", "structure", "crap", "lint"]);
    expect(work.started).toBeNull();
  });

  it("lists an active run with none started", () => {
    const work = RunningWorkRules.of(
      view("checking", [
        plugin("describe", "describe", "queued"),
        plugin("crap", "sense", "queued"),
      ]),
      null,
    ).work();

    expect(work.running).toEqual(["describe", "crap"]);
    expect(work.started).toBeNull();
  });

  it("moves started to the next sense plugin when the first ends", () => {
    const run = (first: PluginRunView["state"]) =>
      view("running", [
        plugin("crap", "sense", first),
        plugin("lint", "sense", first === "running" ? "queued" : "running"),
      ]);

    const during = RunningWorkRules.of(run("running"), null).work();

    expect(during.running).toEqual(["crap", "lint"]);
    expect(during.started).toBe("crap");

    const after = RunningWorkRules.of(
      view("running", [
        plugin("crap", "sense", "finished"),
        plugin("lint", "sense", "queued"),
      ]),
      null,
    ).work();

    expect(after.running).toEqual(["lint"]);
    expect(after.started).toBe("lint");
  });

  it("moves started to the first sense plugin when the describe plugin ends", () => {
    const work = RunningWorkRules.of(
      view("running", [
        plugin("describe", "describe", "finished"),
        plugin("crap", "sense", "queued"),
      ]),
      null,
    ).work();

    expect(work.running).toEqual(["crap"]);
    expect(work.started).toBe("crap");
  });

  it("reports an ended run as running nothing", () => {
    const work = RunningWorkRules.of(
      view("finished", [plugin("crap", "sense", "finished")]),
      null,
    ).work();

    expect(work).toEqual({ running: [], started: null });
  });

  it("lets the active run win over a pending start", () => {
    const work = RunningWorkRules.of(
      view("running", [plugin("crap", "sense", "running")]),
      PENDING,
    ).work();

    expect(work.running).toEqual(["crap"]);
    expect(work.started).toBe("crap");
  });

  it("reports the pending start while an ended run is held", () => {
    const work = RunningWorkRules.of(
      view("finished", [plugin("crap", "sense", "finished")]),
      PENDING,
    ).work();

    expect(work.running).toEqual(["describe", "structure", "crap", "lint"]);
  });

  it("skips extract plugins", () => {
    const work = RunningWorkRules.of(
      view("running", [
        plugin("python", "extract", "running"),
        plugin("crap", "sense", "queued"),
      ]),
      null,
    ).work();

    expect(work.running).toEqual(["crap"]);
    expect(work.started).toBeNull();
  });

  it("started and running name structure only while the plugin runs", () => {
    const during = RunningWorkRules.of(
      view("running", [
        plugin("structure", "sense", "running"),
        plugin("crap", "sense", "queued"),
      ]),
      null,
    ).work();

    expect(during.running).toEqual(["structure", "crap"]);
    expect(during.started).toBe("structure");

    const after = RunningWorkRules.of(
      view("running", [
        plugin("structure", "sense", "finished"),
        plugin("crap", "sense", "queued"),
      ]),
      null,
    ).work();

    expect(after.running).toEqual(["crap"]);
    expect(after.started).toBe("crap");

    const last = RunningWorkRules.of(
      view("running", [plugin("structure", "sense", "finished")]),
      null,
    ).work();

    expect(last).toEqual({ running: [], started: null });
  });
});
