import type { CommitId } from "../../../domain/shared/commit-id.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type {
  ReadScansAtCommit,
  ReadScansAtCommitPorts,
  ScansAtCommit,
} from "./read-scans-at-commit.port.js";

export class ReadScansAtCommitUseCase implements ReadScansAtCommit {
  constructor(private readonly ports: ReadScansAtCommitPorts) {}

  execute(root: RepositoryRoot, commit: CommitId): Promise<ScansAtCommit> {
    return this.ports.comparisons.once(`${root.value}\0${commit.value}`, () =>
      this.ports.scans.scansAt(root, commit, []),
    );
  }
}
