import type { ReportedWarning } from "../../../domain/analysis/checked-findings.value-object.js";
import type { CouplingRow } from "../../../domain/analysis/coupling-metrics.value-object.js";
import type { PolicyRule } from "../../../domain/analysis/policy-rule.value-object.js";
import type {
  BaselineFlags,
  BaselineReport,
} from "../../../domain/history/baseline-report.value-object.js";
import type { Ranked } from "../../../domain/history/ranked.value-object.js";
import type { PartlyChecked } from "../../../domain/plugins/partly-checked.value-object.js";
import type { Repository } from "../../../domain/repository.js";
import type { UnknownFiles } from "../../../domain/sensing/recorded-run.value-object.js";
import type {
  NotMeasured,
  SensorResults,
  SensorStatus,
  UnmeasuredPartNote,
} from "../../../domain/sensing/sensor-results-tally.domain-service.js";
import type { Say } from "../../../domain/shared/process.port.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface CheckRequest {
  root: string;
  policyFile: string | null;
  flags: BaselineFlags;
  named: string[];
}

export interface CheckReportRequest {
  policy: readonly PolicyRule[] | null;
  baselineRoot: RepositoryRoot | null;
  flags: BaselineFlags;
  named: string[];
  rankWithoutPolicy: boolean;
}

export interface CheckReport {
  ranked: Ranked | null;
  baseline: BaselineReport | null;
  warnings: ReportedWarning[];
  metrics: CouplingRow[] | null;
  folderMetrics: CouplingRow[] | null;
  measured: boolean;
  notMeasured: readonly NotMeasured[];
  unmeasuredParts: readonly UnmeasuredPartNote[];
  sensors: readonly SensorStatus[];
  unknownFiles: UnknownFiles | null;
  partlyChecked: PartlyChecked[];
  exit: 0 | 1;
}

export interface SensorResultsReading {
  read(say: Say, root: string, repository: Repository): SensorResults;
}

export interface CheckRepository {
  check(say: Say, request: CheckRequest, repository: Repository): CheckReport;
  report(
    request: CheckReportRequest,
    repository: Repository,
    results: SensorResults,
    extra: { failed: boolean },
  ): CheckReport;
}
