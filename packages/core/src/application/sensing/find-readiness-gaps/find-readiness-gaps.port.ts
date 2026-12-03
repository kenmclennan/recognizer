import type { Gap } from "../../../domain/sensing/gap.value-object.js";
import type { ReadinessInput } from "../../../domain/sensing/sensor-gaps.value-object.js";

export interface FindReadinessGaps {
  find(input: ReadinessInput): Gap[];
}
