import type { Measured } from "../run/scan-plan.value-object.js";
import type { Staleness } from "./staleness.value-object.js";

export type SensorRowState = "ran" | "failed" | "off" | "stale" | "not run";

export class SensorRowFacts {
  constructor(
    readonly registered: boolean,
    readonly unreadable: boolean,
    readonly measured: Measured | null,
  ) {}

  stateWithin(staleness: Staleness, scanned: boolean): SensorRowState {
    if (this.unreadable) {
      return "failed";
    }

    if (this.measured !== null) {
      return staleness.stale(this.measured) ? "stale" : "ran";
    }

    if (!this.registered) {
      return "off";
    }

    return scanned ? "stale" : "not run";
  }
}
