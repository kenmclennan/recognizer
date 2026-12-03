import type { RecordedScanRepository } from "../../../domain/history/recorded-scan.repository.js";
import type { ScanOrigin } from "../../../domain/history/scan-baseline.entity.js";
import type { ScanWindowRepository } from "../../../domain/history/scan-window.repository.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { AdoptScanBaseline } from "./adopt-scan-baseline.port.js";

export class AdoptScanBaselineUseCase implements AdoptScanBaseline {
  constructor(
    private readonly recordedScans: RecordedScanRepository,
    private readonly windows: ScanWindowRepository<RepositoryRoot>,
  ) {}

  execute(root: RepositoryRoot): ScanOrigin {
    const found = this.windows.find(root);

    if (!found.held) {
      throw new Error("no scan is waiting to be adopted");
    }

    const baseline = found.window.baselineOf(this.recordedScans.read(root));

    this.windows.put(root, found.window.adopting(baseline));

    return baseline.shortOrigin();
  }
}
