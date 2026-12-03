import type { RecordedScanRepository } from "../../../domain/history/recorded-scan.repository.js";
import type { ScanOrigin } from "../../../domain/history/scan-baseline.entity.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { ScanWindowsService } from "../services/scan-windows.service.js";
import type { AdoptScanBaseline } from "./adopt-scan-baseline.port.js";

export class AdoptScanBaselineUseCase implements AdoptScanBaseline {
  constructor(
    private readonly recordedScans: RecordedScanRepository,
    private readonly windows: ScanWindowsService,
  ) {}

  execute(key: string, root: RepositoryRoot): ScanOrigin {
    const window = this.windows.find(key);

    if (window === undefined) {
      throw new Error("no scan is waiting to be adopted");
    }

    const baseline = window.baselineOf(this.recordedScans.read(root));

    this.windows.put(key, window.adopting(baseline));

    return baseline.shortOrigin();
  }
}
