import type { Clock } from "../../../domain/shared/clock.port.js";
import type { Git } from "../../../domain/shared/git.port.js";
import type { Scratch } from "../../../domain/shared/scratch.port.js";
import type { ScanCacheRepository } from "../../../domain/visualisation/scan-cache-repository.js";
import type { LimiterService } from "../../services/limiter.service.js";
import type { MemoisedComparisons } from "../memoised-comparisons.js";

export interface HistoricalScanRequest {
  repository: string;
  mode: "incremental";
  sensors: null;
  describe: false;
  ignoreRetiredConfig: true;
  invocation: string[];
}

export interface HistoricalScanEvent {
  type: string;
  stream?: string;
  text?: string;
}

export type HistoricalScanOutcome =
  | { status: "finished" | "stopped" }
  | { status: "failed"; reason: "phases" }
  | { status: "failed"; reason: "invalid-request"; messages: string[] }
  | { status: "failed"; reason: "crashed"; error: unknown }
  | { status: "refused"; reason: "lock" }
  | { status: "refused"; reason: "preflight"; gaps: { line: string }[] };

export interface HistoricalScan {
  start(request: HistoricalScanRequest): {
    readonly events: AsyncIterable<HistoricalScanEvent>;
    readonly outcome: Promise<HistoricalScanOutcome>;
  };
}

export interface HistoricalPorts {
  git: Git;
  scratch: Scratch;
  scan: HistoricalScan;
  cache: ScanCacheRepository;
  clock: Clock;
  comparisons: MemoisedComparisons;
  limiter: LimiterService;
}
