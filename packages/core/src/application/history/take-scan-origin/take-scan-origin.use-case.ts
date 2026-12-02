import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { ScanOriginService } from "../services/scan-origin.service.js";
import type { TakeScanOrigin } from "./take-scan-origin.port.js";

export class TakeScanOriginUseCase implements TakeScanOrigin {
  constructor(private readonly origins: ScanOriginService) {}

  execute(key: string, root: RepositoryRoot): null {
    this.origins.take(key, root);

    return null;
  }
}
