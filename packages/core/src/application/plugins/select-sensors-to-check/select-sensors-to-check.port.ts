import type { CheckableSensor } from "../../../domain/plugins/sensor-check.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface SelectSensorsToCheck {
  select(
    root: RepositoryRoot,
    name: string | undefined,
    withSuites?: boolean,
  ): CheckableSensor[];
}
