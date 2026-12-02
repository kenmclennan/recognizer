import { describe, expect, it } from "vitest";
import type { SensingPorts } from "../../src/application/sensing/internal/sensing-ports.js";
import { runSensors } from "../../src/application/sensing/run-sensors.js";
import type {
  PhaseRecorder,
  PlannedSensor,
  RunEntry,
  ScanSink,
  SensorFindings,
  SuiteResult,
} from "../../src/index.js";
import { createFakes } from "../fakes/container.js";
import { repositoryOf } from "../fakes/repository-of.js";

const SINK: ScanSink = {
  stopped: false,
  emit: () => {},
  say: () => {},
  human: () => {},
  flush: async () => {},
};

function sensor(name: string, broken?: string): PlannedSensor {
  return {
    name,
    command: [name],
    runsTests: false,
    scoped: false,
    ...(broken === undefined
      ? {}
      : { manifest: [name], broken: { reason: broken } }),
  };
}

function sensing(
  selected: PlannedSensor[],
  files: Record<string, string> = {},
) {
  const fakes = createFakes();
  const entries: RunEntry[] = [];
  const recorder = {
    start: () => ({ duration_ms: 0 }),
    entry: (_phase: unknown, entry: RunEntry) => {
      entries.push(entry);
    },
  } as unknown as PhaseRecorder;

  for (const one of selected) {
    fakes.sensors.installed.set(one.name, {
      name: one.name,
      runsTests: false,
      held: false,
    });
  }

  const ports = {
    sensors: fakes.sensors,
    clock: fakes.clock,
    findings: fakes.findings,
  } as unknown as SensingPorts;
  const run = (modified: boolean | null = false) =>
    runSensors(ports, {
      root: "/work/repository",
      selected,
      scope: undefined,
      commit: "c0ffee",
      runScope: { kind: "working-tree" },
      modified,
      repository: repositoryOf(files, []),
      limits: {} as never,
      sink: SINK,
      recorder,
    });

  return { fakes, entries, run };
}

function suite(status: SuiteResult["status"], ran?: boolean): SuiteResult {
  return {
    name: "unit",
    status,
    ranAt: null,
    ...(ran === undefined ? {} : { ran }),
  };
}

function wrote(document: Partial<SensorFindings>): Partial<SensorFindings> {
  return document;
}

describe("sensing run-sensors", () => {
  it("passes_the_scope_to_the_sensors", async () => {
    const { fakes, run } = sensing([sensor("tally")]);

    await run(false);

    expect(fakes.sensors.calls).toEqual([
      {
        name: "tally",
        commit: "c0ffee",
        output: "/work/repository/.recognizer/cache/findings/tally.json",
      },
    ]);
  });

  it("records_incomplete_for_a_stopped_document", async () => {
    const { fakes, entries, run } = sensing([sensor("tally")]);

    fakes.sensors.scripted.set("tally", {
      document: wrote({ stopped: { measured: 1, total: 2 } }),
    });

    await run();

    expect(entries).toHaveLength(1);
    expect(entries[0]?.incomplete).toBe(true);
  });

  it("records_incomplete_for_a_partial_suite_that_ran", async () => {
    const { fakes, entries, run } = sensing([sensor("tally")]);

    fakes.sensors.scripted.set("tally", {
      document: wrote({ suites: [suite("partial", true)] }),
    });

    await run();

    expect(entries).toHaveLength(1);
    expect(entries[0]?.incomplete).toBe(true);
  });

  it("records_no_incomplete_key_for_a_partial_suite_that_did_not_run", async () => {
    const { fakes, entries, run } = sensing([sensor("tally")]);

    fakes.sensors.scripted.set("tally", {
      document: wrote({
        suites: [
          { ...suite("ok", true), name: "fast" },
          suite("partial", false),
        ],
      }),
    });

    await run();

    expect(entries).toHaveLength(1);
    expect(entries[0]).not.toHaveProperty("incomplete");
  });

  it("records_the_measured_inputs_into_a_document_the_plugin_wrote_itself", async () => {
    const { fakes, entries, run } = sensing([sensor("tally")], {
      "a.py": "hash-a",
    });

    await run();

    expect(entries).toHaveLength(1);
    expect(entries[0]?.outcome).toBe("ok");
    expect(fakes.findings.saved.at(-1)?.inputs).toEqual({ "a.py": "hash-a" });
  });

  it("keeps_the_inputs_a_sensor_wrote_itself", async () => {
    const { fakes, entries, run } = sensing([sensor("tally")], {
      "a.py": "hash-a",
    });

    fakes.sensors.scripted.set("tally", {
      document: wrote({ inputs: { "b.py": "hash-b" } }),
    });

    await run();

    expect(entries).toHaveLength(1);
    expect(fakes.findings.saved.at(-1)?.inputs).toEqual({ "b.py": "hash-b" });
  });

  it("fails_the_entry_with_the_diagnosis_line_when_unmeasured", async () => {
    const { fakes, entries, run } = sensing([sensor("tally")]);
    const diagnosis = { line: "nothing was measured", unmeasured: true };

    fakes.sensors.scripted.set("tally", {
      document: wrote({ diagnosis: diagnosis as never }),
    });

    await run();

    expect(entries).toHaveLength(1);
    expect(entries[0]?.outcome).toBe("failed");
    expect(entries[0]?.reason).toBe("nothing was measured");
  });

  it("records_each_sensor_in_selected_order_with_its_own_outcome", async () => {
    const { fakes, entries, run } = sensing([
      sensor("alpha", "alpha manifest failed"),
      sensor("beta"),
      sensor("gamma"),
    ]);

    fakes.sensors.scripted.set("gamma", {
      spawned: { reason: "exited 3", status: 3 },
    });

    await run();

    expect(entries.map((one) => [one.name, one.outcome, one.reason])).toEqual([
      ["alpha", "failed", "alpha manifest failed"],
      ["beta", "ok", undefined],
      ["gamma", "failed", "exited 3"],
    ]);
  });
});
