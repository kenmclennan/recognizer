import type {
  Git,
  HistoricalScan,
  HistoricalScanRepository,
  LimiterService,
  ScanCacheRepository,
  Scratch,
  WorkTree,
} from "@recognizer/core";
import { ScanCacheAdapter } from "./adapters/filesystem/scan-cache-adapter.js";
import { WorkTreeAdapter } from "./adapters/filesystem/work-tree-adapter.js";
import { GitHistoricalScanAdapter } from "./adapters/git/git-historical-scan-adapter.js";

export class CompositionRoot {
  historicalScans(ports: {
    readonly git: Pick<Git, "archive">;
    readonly scratch: Scratch;
    readonly scan: HistoricalScan;
    readonly cache: ScanCacheRepository;
    readonly limiter: LimiterService;
  }): HistoricalScanRepository {
    return new GitHistoricalScanAdapter(
      ports.git,
      ports.scratch,
      ports.scan,
      ports.cache,
      ports.limiter,
    );
  }

  historyReads(): { cache: ScanCacheRepository; workTree: WorkTree } {
    return { cache: new ScanCacheAdapter(), workTree: new WorkTreeAdapter() };
  }
}
