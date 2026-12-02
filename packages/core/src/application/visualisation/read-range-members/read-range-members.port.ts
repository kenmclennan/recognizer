import type { Git } from "../../../domain/shared/git.port.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type {
  Failed,
  HistoricalScanRepository,
} from "../../../domain/visualisation/historical-scan.repository.js";
import type { ScanFileText } from "../../../domain/visualisation/scan-cache.repository.js";
import type { ViewRange } from "../../../domain/visualisation/view-range.value-object.js";
import type { MemoisedComparisonsService } from "../services/memoised-comparisons.service.js";

export interface MemberFileTexts {
  readonly path: string;
  readonly basePath: string;
  readonly baseText: string | null;
  readonly headText: string | null;
}

export type RangeMembers =
  | {
      readonly ok: true;
      readonly baseScans: readonly ScanFileText[];
      readonly headScans: readonly ScanFileText[];
      readonly files: MemberFileTexts[];
    }
  | Failed;

export interface ReadRangeMembers {
  execute(root: RepositoryRoot, range: ViewRange): Promise<RangeMembers>;
}

export interface ReadRangeMembersPorts {
  readonly git: Git;
  readonly scans: HistoricalScanRepository;
  readonly comparisons: MemoisedComparisonsService;
}
