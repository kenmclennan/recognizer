import type { RunEntry } from "../shared/run-entry.value-object.js";
import type { PlannedSensor } from "./sensor-planner.domain-service.js";

export class BrokenSensor {
  constructor(
    private readonly sensor: PlannedSensor,
    private readonly reason: string,
  ) {}

  entry(): RunEntry {
    const { sensor, reason } = this;

    return {
      name: sensor.name,
      command: [...(sensor.manifest ?? sensor.command)],
      status: null,
      outcome: "failed",
      duration_ms: 0,
      reason,
      stderr: "",
    };
  }

  line(): string {
    return `${this.sensor.name}: ${this.reason}\n`;
  }
}
