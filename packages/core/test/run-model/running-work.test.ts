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
    const work = workOf(null, PENDING);

    expect(work.running).toEqual(["describe", "structure", "crap", "lint"]);
    expect(work.started).toBeNull();
  });

  it("lists an active run with none started", () => {
    const work = workOf(
      view("checking", [
        plugin("describe", "describe", "queued"),
        plugin("crap", "sense", "queued"),
      ]),
      null,
    );

    expect(work.running).toEqual(["describe", "crap"]);
    expect(work.started).toBeNull();
  });

  it("moves started to the next sense plugin when the first ends", () => {
    const run = (first: PluginRunView["state"]) =>
      view("running", [
        plugin("crap", "sense", first),
        plugin("lint", "sense", first === "running" ? "queued" : "running"),
      ]);

    const during = workOf(run("running"), null);

    expect(during.running).toEqual(["crap", "lint"]);
    expect(during.started).toBe("crap");

    const after = workOf(
      view("running", [
        plugin("crap", "sense", "finished"),
        plugin("lint", "sense", "queued"),
      ]),
      null,
    );

    expect(after.running).toEqual(["lint"]);
    expect(after.started).toBe("lint");
  });

  it("moves started to the first sense plugin when the describe plugin ends", () => {
    const work = workOf(
      view("running", [
        plugin("describe", "describe", "finished"),
        plugin("crap", "sense", "queued"),
      ]),
      null,
    );

    expect(work.running).toEqual(["crap"]);
    expect(work.started).toBe("crap");
  });

  it("reports an ended run as running nothing", () => {
    const work = workOf(
      view("finished", [plugin("crap", "sense", "finished")]),
      null,
    );

    expect(work).toEqual({ running: [], started: null });
  });

  it("lets the active run win over a pending start", () => {
    const work = workOf(
      view("running", [plugin("crap", "sense", "running")]),
      PENDING,
    );

    expect(work.running).toEqual(["crap"]);
    expect(work.started).toBe("crap");
  });

  it("reports the pending start while an ended run is held", () => {
    const work = workOf(
      view("finished", [plugin("crap", "sense", "finished")]),
      PENDING,
    );

    expect(work.running).toEqual(["describe", "structure", "crap", "lint"]);
  });

  it("skips extract plugins", () => {
    const work = workOf(
      view("running", [
        plugin("python", "extract", "running"),
        plugin("crap", "sense", "queued"),
      ]),
      null,
    );

    expect(work.running).toEqual(["crap"]);
    expect(work.started).toBeNull();
  });

  it("started and running name structure only while the plugin runs", () => {
    const during = workOf(
      view("running", [
        plugin("structure", "sense", "running"),
        plugin("crap", "sense", "queued"),
      ]),
      null,
    );

    expect(during.running).toEqual(["structure", "crap"]);
    expect(during.started).toBe("structure");

    const after = workOf(
      view("running", [
        plugin("structure", "sense", "finished"),
        plugin("crap", "sense", "queued"),
      ]),
      null,
    );

    expect(after.running).toEqual(["crap"]);
    expect(after.started).toBe("crap");

    const last = workOf(
      view("running", [plugin("structure", "sense", "finished")]),
      null,
    );

    expect(last).toEqual({ running: [], started: null });
  });
});
