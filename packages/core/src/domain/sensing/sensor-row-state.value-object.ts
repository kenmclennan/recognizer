import type { Measured } from "../run/scan-plan.value-object.js";
import type { FreshnessScope } from "./sensor-freshness.value-object.js";

export type SensorRowState = "ran" | "failed" | "off" | "stale" | "not run";

export class SensorRowFacts {
  constructor(
    readonly registered: boolean,
    readonly unreadable: boolean,
    readonly measured: Measured | null,
    readonly scoped: boolean,
  ) {}

  stateWithin(scope: FreshnessScope): SensorRowState {
    if (this.unreadable) {
      return "failed";
    }

    if (this.measured !== null) {
      return scope.isStale(this.measured, this.scoped) ? "stale" : "ran";
    }

    if (!this.registered) {
      return "off";
    }

    return scope.scanned ? "stale" : "not run";
  }
}
