import type {
  Git,
  HistoricalScan,
  HistoricalScanRepository,
  LimiterService,
  ScanCacheRepository,
  Scratch,
} from "@recognizer/core";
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
}
