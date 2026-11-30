import type { Diagnosis } from "../diagnosis.js";
import type { SensorFindings, SensorWork } from "../sensor-findings.js";

export interface RecordedRun {
  diagnosis: Diagnosis | undefined;
  incomplete: boolean;
  work: SensorWork | undefined;
}

export function recordedOf(document: SensorFindings): RecordedRun {
  return {
    diagnosis: document.diagnosis,
    incomplete:
      document.stopped !== undefined ||
      (document.suites ?? []).some(
        (suite) => suite.status === "partial" && suite.ran !== false,
      ),
    work: document.work,
  };
}
