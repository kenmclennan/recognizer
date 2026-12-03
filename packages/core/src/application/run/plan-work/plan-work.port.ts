import type { PlannedWork } from "../../../domain/run/estimate.value-object.js";

export type WorkScope = { modules?: string[]; suites?: string[] };

export interface PlanWork {
  plannedWork(
    root: string,
    sensor: string,
    scope: WorkScope,
  ): PlannedWork | null;
}
