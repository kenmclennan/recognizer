export type ReportedFinding = Record<string, unknown> & { id: string };

export interface AccumulatedDocument {
  findings_version: 2;
  sensor: { name: string; version: string };
  commit: string;
  modified: boolean;
  settings: Record<string, unknown>;
  findings: ReportedFinding[];
  [fact: string]: unknown;
}
