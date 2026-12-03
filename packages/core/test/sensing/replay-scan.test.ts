import { describe, expect, it } from "vitest";
import {
  type CheckReport,
  CheckRepositoryUseCase,
  InvalidRequest,
  measuredInputs,
  PluginName,
  type Say,
  SensingServices,
  SensorResultsWiring,
  STRUCTURE_SENSOR_NAME,
} from "../../src/index.js";
import { breaching } from "../analysis/analysis-world.js";
import { createFakes } from "../fakes/container.js";

function input() {
  return {
    repository: breaching("c0ffee"),
    scanText: "{}",
    policyText: null,
  };
}

async function replayScan(
  fakes: ReturnType<typeof createFakes>,
  say: Say,
  scan: ReturnType<typeof input>,
): Promise<CheckReport> {
  const replayed = await new SensingServices(fakes)
    .replay(
      fakes.process,
      fakes.scanStaging,
      new SensorResultsWiring(fakes).service(),
    )
    .replay(say, scan);

  return new CheckRepositoryUseCase({
    analysis: fakes.analysis,
    policy: { rulesAt: () => [] },
    languages: fakes.languages,
    results: { read: () => replayed.results },
    baselines: fakes.baseline,
    builtInSensor: PluginName.of(STRUCTURE_SENSOR_NAME),
  }).report(
    {
      policy: null,
      baselineRoot: null,
      flags: { baseline: undefined, update: false, init: false },
      named: [],
      rankWithoutPolicy: false,
    },
    scan.repository,
    replayed.results,
    { failed: replayed.failed },
  );
}

function say(said: string[]) {
  return (_stream: "stdout" | "stderr", text: string) => {
    said.push(text);
  };
}

describe("replayScan", () => {
  it("a replay stages, runs the ticked sensors and removes the folder", async () => {
    const fakes = createFakes();

    fakes.sensors.installed.set("plain", {
      name: "plain",
      runsTests: false,
      held: false,
    });
    fakes.sensors.installed.set("testing", {
      name: "testing",
      runsTests: true,
      held: false,
    });

    const report = await replayScan(fakes, say([]), input());
    const staged = fakes.scanStaging.staged[0];

    expect(fakes.sensors.calls.map((call) => call.name)).toEqual(["plain"]);
    expect(fakes.sensors.calls[0]?.commit).toBe("replay");
    expect(fakes.sensors.calls[0]?.output.startsWith(staged?.root ?? "?")).toBe(
      true,
    );
    expect(fakes.scanStaging.discarded).toEqual([staged?.root]);
    expect(fakes.scratch.folders.size).toBe(0);
    expect(report.sensors.map((one) => one.name)).toContain("plain");
  });

  it("the folder is removed when a sensor fails", async () => {
    const fakes = createFakes();
    const said: string[] = [];

    fakes.sensors.installed.set("plain", {
      name: "plain",
      runsTests: false,
      held: false,
    });
    fakes.sensors.scripted.set("plain", {
      spawned: { reason: "it broke", status: 1 },
    });

    const report = await replayScan(fakes, say(said), input());

    expect(said.join("")).toContain("failed plain: it broke");
    expect(report.exit).toBe(1);
    expect(report.sensors).toContainEqual({
      name: "plain",
      status: "failed",
      reason: "it broke",
    });
    expect(fakes.scratch.folders.size).toBe(0);
  });

  it("a failed sensor's unmeasured parts are not reported", async () => {
    const fakes = createFakes();
    const said: string[] = [];
    const given = input();

    fakes.sensors.installed.set("plain", {
      name: "plain",
      runsTests: false,
      held: false,
    });
    fakes.sensors.scripted.set("plain", {
      document: {
        inputs: measuredInputs(given.repository),
        unmeasuredParts: [{ part: "one", reason: "r" }],
      },
      spawned: { reason: "it broke", status: 1 },
    });

    const report = await replayScan(fakes, say(said), given);

    expect(report.sensors).toContainEqual({
      name: "plain",
      status: "failed",
      reason: "it broke",
    });
    expect(report.unmeasuredParts).toEqual([]);
  });

  it("no registered sensor runs nothing and reports not measured", async () => {
    const fakes = createFakes();
    const report = await replayScan(fakes, say([]), input());

    expect(fakes.sensors.calls).toEqual([]);
    expect(report.measured).toBe(false);
    expect(report.metrics).toBeNull();
  });

  it("a scan with no scratch folder is refused", async () => {
    const fakes = createFakes();

    fakes.scratch.create = () => null;

    await expect(replayScan(fakes, say([]), input())).rejects.toEqual(
      new InvalidRequest(["cannot stage the scan: no scratch folder"]),
    );
  });
});
