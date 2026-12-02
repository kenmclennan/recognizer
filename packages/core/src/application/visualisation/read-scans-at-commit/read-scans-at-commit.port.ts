import type { CommitId } from "../../../domain/shared/commit-id.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type {
  HistoricalScanRepository,
  ScansAt,
} from "../../../domain/visualisation/historical-scan.repository.js";
import type { MemoisedComparisonsService } from "../services/memoised-comparisons.service.js";

export type ScansAtCommit = ScansAt;

export interface ReadScansAtCommit {
  execute(root: RepositoryRoot, commit: CommitId): Promise<ScansAtCommit>;
}

export interface ReadScansAtCommitPorts {
  readonly scans: HistoricalScanRepository;
  readonly comparisons: MemoisedComparisonsService;
}
