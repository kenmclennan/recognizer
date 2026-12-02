import type { RecordedScanRepository } from "../../../domain/history/recorded-scan.repository.js";
import type { ScanOrigin } from "../../../domain/history/scan-baseline.entity.js";
import type { Git } from "../../../domain/shared/git.port.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { ScanWindowsService } from "./scan-windows.service.js";

export interface ScanOriginPorts {
  readonly git: Git;
  readonly recordedScans: RecordedScanRepository;
}

export class ScanOriginService {
  constructor(
    private readonly ports: ScanOriginPorts,
    private readonly windows: ScanWindowsService,
  ) {}

  take(key: string, root: RepositoryRoot): void {
    const inside = this.ports.git.insideWorkTree(root);

    this.windows.put(
      key,
      this.windows.get(key).withOrigin({
        branch: inside ? this.ports.git.branch(root) : null,
        commit: inside ? this.ports.git.commit(root) : null,
      }),
    );
  }

  adopt(key: string, root: RepositoryRoot): ScanOrigin {
    const window = this.windows.find(key);

    if (window === undefined) {
      throw new Error("no scan is waiting to be adopted");
    }

    const baseline = window.baselineOf(this.ports.recordedScans.read(root));

    this.windows.put(key, window.adopting(baseline));

    return baseline.shortOrigin();
  }
}
