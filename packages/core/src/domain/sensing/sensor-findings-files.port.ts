import type { Finding } from "../analysis/finding.entity.js";
import type { StoredOverlay } from "../analysis/findings.repository.js";
import type { TestsDigest } from "../analysis/tests-digest.value-object.js";
import type { Repository } from "../repository.js";
import type { Say } from "../shared/process.port.js";
import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import type { SensorFindings } from "./recorded-run.value-object.js";

export type GatheredFindings =
  | {
      name: string;
      status: "read";
      document: SensorFindings;
      hidden: Finding[];
      valid: boolean;
      reported?: true;
    }
  | { name: string; status: "invalid"; reason: string }
  | { name: string; status: "not-measured"; reason: string }
  | { name: string; status: "unregistered" };

export interface StoredSensorResults {
  readonly gathered: readonly GatheredFindings[];
  readonly hiddenKeys: ReadonlySet<string>;
  readonly overlays: readonly StoredOverlay[];
  readonly tests: TestsDigest;
}

export interface SensorFindingsFiles {
  gather(
    say: Say,
    root: RepositoryRoot,
    repository: Repository,
    allowed: string[],
  ): StoredSensorResults;
}
