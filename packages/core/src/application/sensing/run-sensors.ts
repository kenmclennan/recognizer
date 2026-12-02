import type { PhaseRecorder } from "../../domain/phase-recorder.js";
import type { Repository } from "../../domain/repository.js";
import type { RunScope } from "../../domain/run-scope.js";
import type { ScanSink } from "../../domain/scan-sink.js";
import type { ScopeFile } from "../../domain/sensor-request.js";
import type { PluginLimits } from "../../domain/shared/process.port.js";
import type { SensingPorts } from "./internal/sensing-ports.js";
import type { PlannedSensor } from "./ports/sensors.js";
import { senseOne } from "./sense-one.js";

export interface RunSensorsInput {
  root: string;
  selected: PlannedSensor[];
  scope: ScopeFile | undefined;
  commit: string | null;
  runScope: RunScope;
  modified: boolean | null;
  repository: Repository;
  limits: PluginLimits;
  sink: ScanSink;
  recorder: PhaseRecorder;
}

export async function runSensors(
  ports: SensingPorts,
  input: RunSensorsInput,
): Promise<void> {
  const { clock } = ports;
  const {
    root,
    selected,
    scope,
    commit,
    runScope,
    modified,
    repository,
    limits,
    sink,
    recorder,
  } = input;
  const phase = recorder.start("sense");

  sink.emit({
    type: "phase",
    phase: "sense",
    detail: { total: selected.length },
  });

  const senseFrom = clock.awake();

  const runnable = selected.filter((one) => one.broken === undefined);

  for (const one of selected) {
    if (one.broken !== undefined) {
      sink.say("stderr", `${one.name}: ${one.broken.reason}\n`);

      recorder.entry(phase, {
        name: one.name,
        command: one.manifest ?? one.command,
        status: null,
        outcome: "failed",
        duration_ms: 0,
        reason: one.broken.reason,
        stderr: "",
      });
    }
  }

  for (const one of runnable) {
    sink.emit({ type: "start", phase: "sense", name: one.name });

    const entry = await senseOne(
      ports,
      {
        root,
        commit: commit ?? "",
        runScope,
        modified,
        repository,
        limits,
        sink,
      },
      {
        ...one,
        ...(scope !== undefined && one.scoped
          ? { modules: scope.names.length }
          : {}),
      },
    );

    recorder.entry(phase, entry);
  }

  if (sink.stopped) {
    return;
  }

  phase.duration_ms = clock.awake() - senseFrom;
}
