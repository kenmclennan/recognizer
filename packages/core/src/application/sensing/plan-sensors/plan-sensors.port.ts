import type { SensorPlan } from "../../../domain/sensing/sensor-planner.domain-service.js";
import type { SensorPlanInput } from "../../../domain/sensing/sensors.port.js";

export interface PlanSensors {
  plan(input: SensorPlanInput): SensorPlan;
}
