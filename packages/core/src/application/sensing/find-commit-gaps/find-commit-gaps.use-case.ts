import {
  type Gap,
  NO_COMMIT_FIX,
  OutsideFix,
} from "../../../domain/sensing/gap.value-object.js";
import type { CommitGapsInput } from "../../../domain/sensing/sensor-gaps.value-object.js";
import type { FindCommitGaps } from "./find-commit-gaps.port.js";

export class FindCommitGapsUseCase implements FindCommitGaps {
  find(input: CommitGapsInput): Gap[] {
    return input.commit === null && input.sensors.length > 0
      ? [
          {
            id: "no-commit",
            line: "the folder has no git commit",
            needs: input.sensors.map((one) => one.name),
            fix: new OutsideFix(NO_COMMIT_FIX),
          },
        ]
      : [];
  }
}
