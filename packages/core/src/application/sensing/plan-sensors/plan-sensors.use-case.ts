import type {
  SensorPlan,
  SensorPlanInput,
} from "../../../domain/sensing/sensor-plan.value-object.js";
import type { SensorPlanningService } from "../services/sensor-planning.service.js";
import type { PlanSensors } from "./plan-sensors.port.js";

export class PlanSensorsUseCase implements PlanSensors {
  constructor(private readonly planning: SensorPlanningService) {}

  plan(input: SensorPlanInput): SensorPlan {
    return this.planning.plan(input);
  }
}
