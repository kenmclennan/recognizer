import type { Gap } from "../../../domain/sensing/gap.value-object.js";
import type { CommitGapsInput } from "../../../domain/sensing/sensor-gaps.value-object.js";

export interface FindCommitGaps {
  find(input: CommitGapsInput): Gap[];
}
