import type {
  RecordedScan,
  RecordedScanRepository,
} from "../../../domain/history/recorded-scan.repository.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { ScanOriginService } from "../services/scan-origin.service.js";
import type { ScanWindowsService } from "../services/scan-windows.service.js";
import type { SeedScanBaseline } from "./seed-scan-baseline.port.js";

export class SeedScanBaselineUseCase implements SeedScanBaseline {
  constructor(
    private readonly recordedScans: RecordedScanRepository,
    private readonly windows: ScanWindowsService,
    private readonly origins: ScanOriginService,
  ) {}

  execute(key: string, root: RepositoryRoot): boolean {
    if (this.windows.find(key)?.isSeeded() === true) {
      return false;
    }

    const listing = this.recordedScans
      .read(root)
      .filter((scan) => scan.files.length > 0);

    if (listing.length === 0) {
      return false;
    }

    this.origins.take(key, root);

    const window = this.windows.get(key);
    const commit = SeedScanBaselineUseCase.scannedCommit(listing);

    if (commit !== null && window.origin?.commit != null) {
      this.windows.put(
        key,
        window.withOrigin({ branch: window.origin.branch, commit }),
      );
    }

    this.origins.adopt(key, root);

    return true;
  }

  private static scannedCommit(scans: readonly RecordedScan[]): string | null {
    const commits = new Set(scans.map((scan) => scan.commit ?? null));
    const [only] = [...commits];

    return commits.size === 1 && only !== undefined ? only : null;
  }
}
