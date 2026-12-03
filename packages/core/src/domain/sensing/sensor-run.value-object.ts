import type { Repository } from "../repository.js";
import type { PhaseRecorder } from "../run/phase-recorder.port.js";
import type { ScanSink } from "../run/scan-sink.port.js";
import type { PluginLimits } from "../shared/process.port.js";
import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import type { RunScope } from "../shared/run-scope.value-object.js";
import type { PlannedSensor } from "./sensor-plan.value-object.js";
import type { ScopeFile } from "./sensor-request.value-object.js";

export interface RunSensorsInput {
  readonly root: RepositoryRoot;
  readonly selected: PlannedSensor[];
  readonly scope: ScopeFile | undefined;
  readonly commit: string | null;
  readonly runScope: RunScope;
  readonly modified: boolean | null;
  readonly repository: Repository;
  readonly limits: PluginLimits;
  readonly sink: ScanSink;
  readonly recorder: PhaseRecorder;
}

export interface SenseOneInput {
  readonly root: RepositoryRoot;
  readonly commit: string;
  readonly runScope: RunScope;
  readonly modified: boolean | null;
  readonly repository: Repository;
  readonly limits: PluginLimits;
  readonly sink: ScanSink;
}
