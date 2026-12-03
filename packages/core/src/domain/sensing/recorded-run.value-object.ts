import type { Diagnosis } from "../analysis/diagnosis.value-object.js";
import type {
  SensorFindings,
  SensorWork,
} from "./sensor-findings.value-object.js";

export class RecordedRun {
  private constructor(
    readonly diagnosis: Diagnosis | undefined,
    readonly incomplete: boolean,
    readonly work: SensorWork | undefined,
  ) {}

  static of(document: SensorFindings): RecordedRun {
    return new RecordedRun(
      document.diagnosis,
      document.stopped !== undefined ||
        (document.suites ?? []).some(
          (suite) => suite.status === "partial" && suite.ran !== false,
        ),
      document.work,
    );
  }
}
