import type { ConfigDocument } from "../../../domain/configuration/config-document.entity.js";
import type { Diagnosis } from "../../../domain/diagnosis.js";
import type {
  PluginEvent,
  SuiteDuration,
} from "../../../domain/plugin-event.js";
import type {
  InstalledRead,
  ManifestCommandReader,
} from "../../../domain/plugins/installed-sensors.value-object.js";
import type { SensorReport } from "../../../domain/plugins/sensor-check.value-object.js";
import type { RunScope } from "../../../domain/run-scope.js";
import type { SensorRequest } from "../../../domain/sensor-request.js";
import type { PluginLimits } from "../../../domain/shared/process.port.js";

export interface SensorSelectionInput {
  root: string;
  config: ConfigDocument | null;
  limits: PluginLimits;
  sense: null | "all" | SensorRequest[];
}

export interface SensorSelection {
  selected: { name: string; command: string[]; manifest?: string[] }[];
  installed: InstalledRead;
}

export interface SensorPlanInput {
  selection: SensorSelection;
  sense: null | "all" | SensorRequest[];
  config: ConfigDocument | null;
  suitesFile: string | undefined;
  modulesFile: string | undefined;
}

export interface PlannedSensor {
  name: string;
  command: string[];
  runsTests: boolean;
  scoped: boolean;
  manifest?: string[];
  broken?: { reason: string };
}

export interface SensorPlan {
  selected: PlannedSensor[];
  chosen: Record<string, string[]>;
}

export interface SpawnCall {
  root: string;
  name: string;
  command: string[];
  manifest: string[] | null;
  commit: string;
  output: string;
  scope: RunScope;
  env: Record<string, string>;
  limits: PluginLimits;
  onEvent: (name: string, event: PluginEvent) => void;
  reporting: () => boolean;
}

export interface Spawned {
  reason: string | null;
  stopped?: boolean;
  command: string[];
  status: number | null;
  stderr: string;
  diagnosis: Diagnosis | null;
  firstWorked: number | null;
  suites: SuiteDuration[];
}

export interface Sensors {
  probe(
    program: string,
    args: string[],
  ): { started: boolean; status: number | null };
  readinessReports(
    root: string,
    sensors: { name: string; command: string[]; manifest?: string[] }[],
    limits: PluginLimits,
  ): SensorReport[];
  readManifest(
    limits: PluginLimits,
    command: string[],
  ): ReturnType<ManifestCommandReader>;
  spawn(call: SpawnCall): Promise<Spawned>;
}
