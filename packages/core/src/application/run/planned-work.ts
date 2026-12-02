import { InvalidRequest } from "../../domain/invalid-request.js";
import type { PlannedWork } from "../../domain/run/estimate.js";
import { requestFaults } from "../../domain/run/scan-request.js";
import { RepositoryRoot } from "../../domain/shared/repository-root.value-object.js";
import { CheckSensorsUseCase } from "../plugins/check-sensors/check-sensors.use-case.js";
import {
  SelectSensorsToCheckUseCase,
  type SensorsToCheckPorts,
} from "../plugins/select-sensors-to-check/select-sensors-to-check.use-case.js";
import type { ScopeStaging } from "./ports/scope-staging.js";

export type WorkScope = { modules?: string[]; suites?: string[] };

export type PlannedWorkPorts = SensorsToCheckPorts & { staging: ScopeStaging };

export function plannedWork(
  ports: PlannedWorkPorts,
  root: string,
  sensor: string,
  scope: WorkScope,
): PlannedWork | null {
  const { modules, suites } = scope;
  const faults = requestFaults({
    repository: root,
    mode: "incremental",
    sensors: [{ name: sensor, ...(suites === undefined ? {} : { suites }) }],
    describe: false,
    ...(modules === undefined ? {} : { modules: { file: "", names: modules } }),
    ignoreRetiredConfig: false,
    invocation: [],
  });

  if (faults.length > 0) {
    throw new InvalidRequest(faults);
  }

  const files = ports.staging.stage(root, "work", modules, undefined);

  try {
    const repository = RepositoryRoot.of(root);
    const checked = new CheckSensorsUseCase(ports).check(
      repository,
      new SelectSensorsToCheckUseCase(ports).select(repository, sensor),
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
