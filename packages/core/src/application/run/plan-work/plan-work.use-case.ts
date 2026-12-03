import { InvalidRequest } from "../../../domain/invalid-request.js";
import type {
  CheckOptions,
  ReadinessWork,
} from "../../../domain/plugins/sensor-check.value-object.js";
import type { PlannedWork } from "../../../domain/run/estimate.value-object.js";
import { ScanRequests } from "../../../domain/run/scan-request.value-object.js";
import type { ScopeStaging } from "../../../domain/run/scope-staging.port.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { PlanWork, WorkScope } from "./plan-work.port.js";

export interface SensorWorkCheck {
  work(
    root: RepositoryRoot,
    sensor: string,
    options: CheckOptions,
  ): ReadinessWork | undefined;
}

export interface PlanWorkPorts {
  staging: ScopeStaging;
  checks: SensorWorkCheck;
}

export class PlanWorkUseCase implements PlanWork {
  constructor(private readonly ports: PlanWorkPorts) {}

  plannedWork(
    root: RepositoryRoot,
    sensor: string,
    scope: WorkScope,
  ): PlannedWork | null {
    const { modules, suites } = scope;
    const faults = ScanRequests.of({
      repository: root.value,
      mode: "incremental",
      sensors: [{ name: sensor, ...(suites === undefined ? {} : { suites }) }],
      describe: false,
      ...(modules === undefined
        ? {}
        : { modules: { file: "", names: modules } }),
      ignoreRetiredConfig: false,
      invocation: [],
    }).faults();

    if (faults.length > 0) {
      throw new InvalidRequest(faults);
    }

    const files = this.ports.staging.stage(root, "work", modules, undefined);

    try {
      const work = this.ports.checks.work(root, sensor, {
        work: true,
        ...(files.modules === undefined ? {} : { modules: files.modules }),
        ...(suites === undefined ? {} : { suites: JSON.stringify(suites) }),
      });

      return work === undefined
        ? null
        : { unit: work.unit, to_perform: work.to_perform };
    } catch {
      return null;
    } finally {
      files.remove();
    }
  }
}
