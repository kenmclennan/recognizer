import type { ConfigDocument } from "../configuration/config-document.entity.js";
import type { InstalledRead } from "../plugins/installed-sensors.value-object.js";
import type { PluginLimits } from "../shared/process.port.js";
import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import type { SensorRequest } from "./sensor-request.value-object.js";
import type { SensorProgram } from "./sensors.port.js";

export interface SensorSelectionInput {
  readonly root: RepositoryRoot;
  readonly config: ConfigDocument | null;
  readonly limits: PluginLimits;
  readonly sense: null | "all" | SensorRequest[];
}

export interface SensorSelection {
  readonly selected: SensorProgram[];
  readonly installed: InstalledRead;
}

export interface SensorPlanInput {
  readonly selection: SensorSelection;
  readonly sense: null | "all" | SensorRequest[];
  readonly config: ConfigDocument | null;
  readonly suitesFile: string | undefined;
  readonly modulesFile: string | undefined;
}

export interface SensorPlanRequest {
  readonly selection: SensorSelection;
  readonly sense: null | "all" | SensorRequest[];
  readonly config: ConfigDocument | null;
  readonly suites: { readonly value: unknown } | undefined;
  readonly modules: string | undefined;
}

export interface PlannedSensor {
  readonly name: string;
  readonly command: string[];
  readonly runsTests: boolean;
  readonly scoped: boolean;
  readonly manifest?: string[];
  readonly broken?: { reason: string };
}

export interface SensorPlan {
  readonly selected: PlannedSensor[];
  readonly chosen: Record<string, string[]>;
}
