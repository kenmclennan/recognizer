import type { Coupling } from "../analysis/coupling-metrics.value-object.js";
import type { SensorFindings } from "./sensor-findings.value-object.js";

export interface SensorStatus {
  readonly name: string;
  readonly status: "ran" | "failed" | "stale" | "missing";
  readonly reason?: string;
  readonly reported?: true;
  readonly out_of_date?: number;
  readonly measured?: false;
}

export interface NotMeasured {
  readonly sensor: string;
  readonly state: "missing" | "stale";
}

export interface UnmeasuredPartNote {
  readonly sensor: string;
  readonly part: string;
  readonly reason: string;
}

export interface SensorResults {
  readonly documents: SensorFindings[];
  readonly sensors: SensorStatus[];
  readonly notMeasured: NotMeasured[];
  readonly unmeasuredParts: UnmeasuredPartNote[];
  readonly measured: boolean;
  readonly coupling: Coupling;
  readonly hiddenKeys: Set<string>;
}
