import {
  type Git,
  type HistoricalScan,
  type HistoricalScanRepository,
  type LimiterService,
  type RunLog,
  type RunPhases,
  type RunPorts,
  RunRecorderService,
  type RunRecorders,
  type RunScan,
  type RunScans,
  RunScanUseCase,
  type ScanCacheRepository,
  type ScanSink,
  type Scratch,
  type WorkTree,
} from "@recognizer/core";
import { ScanCacheAdapter } from "./adapters/filesystem/scan-cache-adapter.js";
import { WorkTreeAdapter } from "./adapters/filesystem/work-tree-adapter.js";
import { GitHistoricalScanAdapter } from "./adapters/git/git-historical-scan-adapter.js";

export class CompositionRoot implements RunScans, RunRecorders {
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

  runScan(ports: RunPorts, phases: RunPhases): RunScan {
    return new RunScanUseCase(ports, phases, this);
  }

  recorder(sink: ScanSink, runLog: RunLog | null): RunRecorderService {
    return new RunRecorderService(sink, runLog);
  }
}
