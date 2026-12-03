import type { Repository } from "../../../domain/repository.js";
import type { SensorFindings } from "../../../domain/sensing/sensor-findings.value-object.js";

export interface ReportRequest {
  root: string;
  as: string | undefined;
  findingsDocument: () => ParsedFindings;
  repository: () => Repository;
}

export type ParsedFindings =
  | { ok: true; document: unknown }
  | { ok: false; message: string };

export type ReportOutcome =
  | { ok: true; name: string; commit: string; document: SensorFindings }
  | { ok: false; message: string };

export interface ReportFindings {
  report(request: ReportRequest): ReportOutcome;
}
