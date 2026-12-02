import type { ScanRunRecord } from "./scan-run-record.entity.js";

export interface IdlePhase {
  readonly phase: "describe" | "sense";
  readonly cause: "no-entries";
}

export class IdlePhases {
  private constructor(
    private readonly record: Pick<
      ScanRunRecord,
      "ran" | "describe" | "sensors"
    >,
  ) {}

  static of(
    record: Pick<ScanRunRecord, "ran" | "describe" | "sensors">,
  ): IdlePhases {
    return new IdlePhases(record);
  }

  phases(): IdlePhase[] {
    const { record } = this;
    const ran = record.ran;

    if (ran === null) {
      return [];
    }

    const requested: IdlePhase["phase"][] = [];

    if (record.describe) {
      requested.push("describe");
    }

    if (record.sensors.length > 0) {
      requested.push("sense");
    }

    return requested
      .filter((phase) => !ran.includes(phase))
      .map((phase) => ({ phase, cause: "no-entries" }));
  }

  nothingRanText(): string {
    return this.phases()
      .map(({ phase }) => `${phase} did not run: it ran no entries`)
      .join("; ");
  }
}
