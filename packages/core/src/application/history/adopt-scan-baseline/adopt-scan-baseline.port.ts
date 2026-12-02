import type { ScanOrigin } from "../../../domain/history/scan-baseline.entity.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface AdoptScanBaseline {
  execute(key: string, root: RepositoryRoot): ScanOrigin;
}
