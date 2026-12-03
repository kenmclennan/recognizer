import {
  type ChangeMarks,
  type Changes,
  MarkedChanges,
  NameStatus,
  type Repository,
  type RepositoryRoot,
  type ViewChange,
} from "@recognizer/core";
import type { Io } from "../../cli.js";

export class ChangesAdapter implements Changes {
  constructor(private readonly io: Io) {}

  marks(
    root: RepositoryRoot,
    change: ViewChange,
    repository: Repository,
    base: Repository | null,
  ): ChangeMarks | null {
    const result = this.io.run("git", [
      "-C",
      root.value,
      "diff",
      "-M",
      "--name-status",
      "-z",
      `${change.base}...${change.head}`,
    ]);

    if (!result.started || result.status !== 0) {
      return null;
    }

    return MarkedChanges.of(
      NameStatus.of(result.stdout).entries(),
      repository,
      base,
    );
  }
}
