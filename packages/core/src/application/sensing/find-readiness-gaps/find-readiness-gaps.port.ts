import type { Gap } from "../../../domain/sensing/gap.value-object.js";
import type { ReadinessInput } from "../../../domain/sensing/sensors.port.js";

export interface FindReadinessGaps {
  find(input: ReadinessInput): Gap[];
}
