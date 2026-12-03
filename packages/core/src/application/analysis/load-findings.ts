import type { Repository } from "../../domain/repository.js";
import type { SensorResults } from "../../domain/sensing/sensor-results.value-object.js";
import type { SensorFindings } from "../../domain/sensor-findings.js";
import type { Say } from "../../domain/shared/process.port.js";

export interface LoadFindingsPorts {
  results: {
    read(say: Say, root: string, repository: Repository): SensorResults;
  };
}

export function loadResults(
  ports: LoadFindingsPorts,
  say: Say,
  root: string,
  repository: Repository,
): SensorResults {
  return ports.results.read(say, root, repository);
}

export function loadFindings(
  ports: LoadFindingsPorts,
  say: Say,
  root: string,
  repository: Repository,
): SensorFindings[] {
  return loadResults(ports, say, root, repository).documents;
}
