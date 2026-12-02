import type {
  SensorPlan,
  SensorPlanInput,
} from "../../../domain/sensing/sensor-plan.value-object.js";

export interface PlanSensors {
  plan(input: SensorPlanInput): SensorPlan;
}
