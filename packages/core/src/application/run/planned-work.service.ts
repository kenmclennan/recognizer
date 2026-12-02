import { InvalidRequest } from "../../domain/invalid-request.js";
import type { PlannedWork } from "../../domain/run/estimate.value-object.js";
import { ScanRequests } from "../../domain/run/scan-request.value-object.js";
import { RepositoryRoot } from "../../domain/shared/repository-root.value-object.js";
import { CheckSensorsUseCase } from "../plugins/check-sensors/check-sensors.use-case.js";
import {
  SelectSensorsToCheckUseCase,
  type SensorsToCheckPorts,
} from "../plugins/select-sensors-to-check/select-sensors-to-check.use-case.js";
import type { ScopeStaging } from "./ports/scope-staging.port.js";

export type WorkScope = { modules?: string[]; suites?: string[] };

export type PlannedWorkPorts = SensorsToCheckPorts & { staging: ScopeStaging };

export class PlannedWorkService {
  constructor(private readonly ports: PlannedWorkPorts) {}

  plannedWork(
    root: string,
    sensor: string,
    scope: WorkScope,
  ): PlannedWork | null {
    const { modules, suites } = scope;
    const faults = ScanRequests.of({
      repository: root,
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
      const repository = RepositoryRoot.of(root);
      const checked = new CheckSensorsUseCase(this.ports).check(
        repository,
        new SelectSensorsToCheckUseCase(this.ports).select(repository, sensor),
        {
          work: true,
          ...(files.modules === undefined ? {} : { modules: files.modules }),
          ...(suites === undefined ? {} : { suites: JSON.stringify(suites) }),
        },
      );
      const work = checked[0]?.work;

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
