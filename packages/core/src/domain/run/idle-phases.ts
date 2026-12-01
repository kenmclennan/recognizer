import type { ScanRunRecord } from "./scan-run-record.js";

export interface IdlePhase {
  phase: "describe" | "sense";
  cause: "no-entries";
}

export function idlePhases(
  record: Pick<ScanRunRecord, "ran" | "describe" | "sensors">,
): IdlePhase[] {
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

export function nothingRanText(idle: IdlePhase[]): string {
  return idle
    .map(({ phase }) => `${phase} did not run: it ran no entries`)
    .join("; ");
}
