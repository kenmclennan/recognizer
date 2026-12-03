import type { Gap } from "../../../domain/sensing/gap.value-object.js";
import type { ProgramGapsInput } from "../../../domain/sensing/sensor-gaps.value-object.js";

export interface FindProgramGaps {
  find(input: ProgramGapsInput): Gap[];
}
