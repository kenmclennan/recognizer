import type { CheckableSensor } from "../../../domain/plugins/sensor-check.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export type SensorGuide = { text: string } | { failure: string };

export interface GuideSensor {
  guide(root: RepositoryRoot, sensor: CheckableSensor): SensorGuide;
}
