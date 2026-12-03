import {
  type Diagnosis,
  DiagnosisReading,
} from "../analysis/diagnosis.value-object.js";
import { EntryOutcome } from "./entry-outcome.value-object.js";
import type { RunRecord } from "./run-record.value-object.js";

export type SensorRefusal = {
  readonly reason: string;
  readonly diagnosis?: Diagnosis;
  readonly at: number;
};

export class RunHistory {
  constructor(private readonly records: readonly RunRecord[]) {}

  latestRefusal(name: string, since: number | null): SensorRefusal | null {
    for (const record of this.records) {
      const entry = RunHistory.senseEntries(record).find(
        (one) => one.name === name,
      );

      if (entry === undefined) {
        continue;
      }

      const outcome = new EntryOutcome(entry);
      const at = Date.parse(record.finished ?? record.started);

      if (!outcome.failed || Number.isNaN(at)) {
        return null;
      }

      if (since !== null && at <= since) {
        return null;
      }

      const diagnosis = new DiagnosisReading(entry.diagnosis).diagnosis();

      return {
        reason: outcome.reason("failed"),
        ...(diagnosis === null ? {} : { diagnosis }),
        at,
      };
    }

    return null;
  }

  refusals(
    names: readonly string[],
    since: (name: string) => number | null,
  ): Record<string, SensorRefusal> {
    const found: Record<string, SensorRefusal> = {};

    for (const name of names) {
      const refusal = this.latestRefusal(name, since(name));

      if (refusal !== null) {
        found[name] = refusal;
      }
    }

    return found;
  }

  private static senseEntries(record: RunRecord) {
    if (record.kind === "sense") {
      return record.entries ?? [];
    }

    if (record.kind !== "scan") {
      return [];
    }

    return (record.phases ?? [])
      .filter((phase) => phase.phase === "sense")
      .flatMap((phase) => phase.entries);
  }
}
