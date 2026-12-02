import type { Repository } from "../../domain/repository.js";
import type { SensorFindings } from "../../domain/sensor-findings.js";
import type { Say } from "../../domain/shared/process.port.js";
import {
  type ReadSensorResultsPorts,
  readSensorResults,
  type SensorResults,
} from "../sensing/read-sensor-results.js";

export type LoadFindingsPorts = ReadSensorResultsPorts;

export function loadResults(
  ports: LoadFindingsPorts,
  say: Say,
  root: string,
  repository: Repository,
): SensorResults {
  return readSensorResults(ports, say, root, repository);
}

export function loadFindings(
  ports: LoadFindingsPorts,
  say: Say,
  root: string,
  repository: Repository,
): SensorFindings[] {
  return loadResults(ports, say, root, repository).documents;
}
