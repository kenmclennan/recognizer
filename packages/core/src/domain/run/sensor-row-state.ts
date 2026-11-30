export type SensorRowState = "ran" | "failed" | "off" | "stale" | "not run";

export interface SensorRowFacts {
  registered: boolean;
  unreadable: boolean;
  read: boolean;
  stale: boolean;
  scanned: boolean;
}

export function sensorRowStateOf(facts: SensorRowFacts): SensorRowState {
  if (facts.unreadable) {
    return "failed";
  }

  if (facts.read) {
    return facts.stale ? "stale" : "ran";
  }

  if (!facts.registered) {
    return "off";
  }

  return facts.scanned ? "stale" : "not run";
}
