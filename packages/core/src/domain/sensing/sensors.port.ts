import type { Diagnosis } from "../analysis/diagnosis.value-object.js";
import type { ConfigDocument } from "../configuration/config-document.value-object.js";
import type { ParsedDocument } from "../plugins/document-validators.port.js";
import type { InstalledRead } from "../plugins/installed-sensors.value-object.js";
import type {
  PluginEvent,
  SuiteDuration,
} from "../plugins/plugin-event.event.js";
import type { ManifestRead } from "../plugins/plugin-manifest.value-object.js";
import type {
  ProgramRun,
  ProgramRunOptions,
} from "../plugins/programs.port.js";
import type { Repository } from "../repository.js";
import type { PhaseRecorder } from "../run/phase-recorder.port.js";
import type { ScanSink } from "../run/scan-sink.port.js";
import type { PluginLimits } from "../shared/process.port.js";
import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import type { RunScope } from "../shared/run-scope.value-object.js";
import type { CheckLanguages } from "./check-languages.value-object.js";
import type { PlannedSensor } from "./sensor-planner.domain-service.js";
import type {
  SensorRequest,
  SensorSelection,
} from "./sensor-selector.domain-service.js";

export interface CommitGapsInput {
  readonly commit: string | null;
  readonly sensors: readonly { name: string; command: readonly string[] }[];
}

export interface ProgramGapsInput {
  readonly sensors: readonly SensorProgram[];
  readonly install: Readonly<Record<string, string>>;
}

export interface ReadinessInput {
  readonly root: RepositoryRoot;
  readonly commit: string | null;
  readonly sensors: readonly SensorProgram[];
  readonly limits: PluginLimits;
  readonly languages: CheckLanguages;
}

export interface SensorSelectionInput {
  readonly root: RepositoryRoot;
  readonly config: ConfigDocument | null;
  readonly limits: PluginLimits;
  readonly sense: null | "all" | readonly SensorRequest[];
}

export interface SensorPlanInput {
  readonly selection: SensorSelection;
  readonly sense: null | "all" | readonly SensorRequest[];
  readonly config: ConfigDocument | null;
  readonly suitesFile: string | undefined;
  readonly modulesFile: string | undefined;
}

export interface RunSensorsInput {
  readonly root: RepositoryRoot;
  readonly selected: readonly PlannedSensor[];
  readonly scope: ScopeFile | undefined;
  readonly commit: string | null;
  readonly runScope: RunScope;
  readonly modified: boolean | null;
  readonly repository: Repository;
  readonly limits: PluginLimits;
  readonly sink: ScanSink;
  readonly recorder: PhaseRecorder;
}

export interface ScopeFile {
  readonly file: string;
  readonly names: readonly string[];
}

export interface SensorProgram {
  readonly name: string;
  readonly command: readonly string[];
  readonly manifest?: readonly string[];
}

export interface SpawnCall {
  readonly root: RepositoryRoot;
  readonly name: string;
  readonly command: readonly string[];
  readonly manifest: readonly string[] | null;
  readonly commit: string;
  readonly output: string;
  readonly scope: RunScope;
  readonly env: Readonly<Record<string, string>>;
  readonly limits: PluginLimits;
  readonly onEvent: (name: string, event: PluginEvent) => void;
  readonly reporting: () => boolean;
}

export interface Spawned {
  readonly reason: string | null;
  readonly stopped?: boolean;
  readonly command: readonly string[];
  readonly status: number | null;
  readonly stderr: string;
  readonly diagnosis: Diagnosis | null;
  readonly firstWorked: number | null;
  readonly suites: readonly SuiteDuration[];
}

export interface Sensors {
  probe(
    program: string,
    args: string[],
  ): { started: boolean; status: number | null };
  runCheck(words: readonly string[], options: ProgramRunOptions): ProgramRun;
  parseCheck(text: string): ParsedDocument;
  readManifest(limits: PluginLimits, command: readonly string[]): ManifestRead;
  spawn(call: SpawnCall): Promise<Spawned>;
}
