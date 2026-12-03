import type {
  PlanRequest,
  ScanPlanView,
} from "../../../domain/run/plan-request.value-object.js";

export interface PlanScan {
  plan(request: PlanRequest): ScanPlanView;
}
