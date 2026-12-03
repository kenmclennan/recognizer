import type { ScanEvent } from "../scan-event.js";
import type { ScanStatus } from "../scan-status.js";
import type { PlanRequest, ScanPlanView } from "./plan-request.value-object.js";
import type { ScanOutcome } from "./scan-outcome.value-object.js";
import type { ScanRequest } from "./scan-request.value-object.js";

export interface RunningScan {
  readonly events: AsyncIterable<ScanEvent>;
  readonly outcome: Promise<ScanOutcome>;
  stop(): Promise<void>;
}

export interface Scan {
  start(request: ScanRequest): RunningScan;
  status(repository: string): Promise<ScanStatus>;
  plan(request: PlanRequest): Promise<ScanPlanView>;
}
