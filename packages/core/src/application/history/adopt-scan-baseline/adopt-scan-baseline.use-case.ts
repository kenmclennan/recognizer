import type { ScanOrigin } from "../../../domain/history/scan-baseline.entity.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { ScanOriginService } from "../services/scan-origin.service.js";
import type { AdoptScanBaseline } from "./adopt-scan-baseline.port.js";

export class AdoptScanBaselineUseCase implements AdoptScanBaseline {
  constructor(private readonly origins: ScanOriginService) {}

  execute(key: string, root: RepositoryRoot): ScanOrigin {
    return this.origins.adopt(key, root);
  }
}
