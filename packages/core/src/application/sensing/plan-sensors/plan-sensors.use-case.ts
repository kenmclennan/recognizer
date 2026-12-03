import { InvalidRequest } from "../../../domain/invalid-request.js";
import type { SelectionFiles } from "../../../domain/sensing/selection-files.port.js";
import type { SensorPlan } from "../../../domain/sensing/sensor-planner.domain-service.js";
import { SensorPlanner } from "../../../domain/sensing/sensor-planner.domain-service.js";
import type { SensorPlanInput } from "../../../domain/sensing/sensors.port.js";
import { SuiteSelection } from "../../../domain/sensing/suite-selection.specification.js";
import type { PlanSensors } from "./plan-sensors.port.js";

export class PlanSensorsUseCase implements PlanSensors {
  constructor(private readonly files: SelectionFiles) {}

  plan(input: SensorPlanInput): SensorPlan {
    const { suitesFile, modulesFile } = input;

    return new SensorPlanner().plan({
      selection: input.selection,
      sense: input.sense,
      config: input.config,
      suites:
        suitesFile === undefined
          ? undefined
          : { value: this.suitesValue(suitesFile) },
      modules:
        modulesFile === undefined
          ? undefined
          : this.files.absolute(modulesFile),
    });
  }

  private suitesValue(file: string): unknown {
    const read = this.files.readJson(file);

    if (read.kind === "unreadable") {
      throw new InvalidRequest([
        `cannot read --suites file ${file}: ${read.reason}`,
      ]);
    }

    if (read.kind === "invalid") {
      throw SuiteSelection.invalidJson(read.reason);
    }

    return read.value;
  }
}
