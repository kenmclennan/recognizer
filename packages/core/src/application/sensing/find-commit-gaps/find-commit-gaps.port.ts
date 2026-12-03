import type { Gap } from "../../../domain/sensing/gap.value-object.js";
import type { CommitGapsInput } from "../../../domain/sensing/sensors.port.js";

export interface FindCommitGaps {
  find(input: CommitGapsInput): Gap[];
}
