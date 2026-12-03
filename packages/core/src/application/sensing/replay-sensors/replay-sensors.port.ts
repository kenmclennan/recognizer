import type { Repository } from "../../../domain/repository.js";
import type { SensorResults } from "../../../domain/sensing/sensor-results-tally.domain-service.js";
import type { Say } from "../../../domain/shared/process.port.js";

export interface ReplayedScan {
  repository: Repository;
  scanText: string;
  policyText: string | null;
}

export interface ReplayedResults {
  results: SensorResults;
  failed: boolean;
}

export interface ReplaySensors {
  replay(say: Say, scan: ReplayedScan): Promise<ReplayedResults>;
}
