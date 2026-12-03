import type { PlannedWork } from "../../../domain/run/estimate.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export type WorkScope = { modules?: string[]; suites?: string[] };

export interface PlanWork {
  plannedWork(
    root: RepositoryRoot,
    sensor: string,
    scope: WorkScope,
  ): PlannedWork | null;
}
