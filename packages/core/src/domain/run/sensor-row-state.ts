export type SensorRowState = "ran" | "failed" | "off" | "stale" | "not run";

export interface SensorRowFacts {
  registered: boolean;
  unreadable: boolean;
  read: boolean;
  stale: boolean;
}

export function sensorRowStateOf(facts: SensorRowFacts): SensorRowState {
  if (facts.unreadable) {
    return "failed";
  }

  if (facts.read) {
    return facts.stale ? "stale" : "ran";
  }

  return facts.registered ? "not run" : "off";
}
