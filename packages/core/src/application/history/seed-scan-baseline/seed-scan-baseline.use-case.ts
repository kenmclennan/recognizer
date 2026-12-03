import type {
  RecordedScan,
  RecordedScanRepository,
} from "../../../domain/history/recorded-scan.repository.js";
import type { ScanWindowRepository } from "../../../domain/history/scan-window.repository.js";
import type { Git } from "../../../domain/shared/git.port.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { SeedScanBaseline } from "./seed-scan-baseline.port.js";

export interface SeedScanBaselinePorts {
  readonly git: Git;
  readonly recordedScans: RecordedScanRepository;
}

export class SeedScanBaselineUseCase implements SeedScanBaseline {
  constructor(
    private readonly ports: SeedScanBaselinePorts,
    private readonly windows: ScanWindowRepository<RepositoryRoot>,
  ) {}

  execute(root: RepositoryRoot): boolean {
    if (this.windows.get(root).isSeeded()) {
      return false;
    }

    const scans = this.ports.recordedScans.read(root);
    const listing = scans.filter((scan) => scan.files.length > 0);

    if (listing.length === 0) {
      return false;
    }

    const window = this.windows
      .get(root)
      .withOrigin(this.origin(root, listing));

    this.windows.put(root, window.adopting(window.baselineOf(scans)));

    return true;
  }

  private origin(root: RepositoryRoot, listing: readonly RecordedScan[]) {
    if (!this.ports.git.insideWorkTree(root)) {
      return { branch: null, commit: null };
    }

    const commit = this.ports.git.commit(root);

    return {
      branch: this.ports.git.branch(root),
      commit:
        commit === null
          ? null
          : (SeedScanBaselineUseCase.scannedCommit(listing) ?? commit),
    };
  }

  private static scannedCommit(scans: readonly RecordedScan[]): string | null {
    const commits = new Set(scans.map((scan) => scan.commit ?? null));
    const [only] = [...commits];

    return commits.size === 1 && only !== undefined ? only : null;
  }
}
