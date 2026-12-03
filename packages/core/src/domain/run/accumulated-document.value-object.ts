export type ReportedFinding = Record<string, unknown> & { readonly id: string };

export interface AccumulatedDocument {
  readonly findings_version: 2;
  readonly sensor: { readonly name: string; readonly version: string };
  readonly commit: string;
  readonly modified: boolean;
  readonly settings: Record<string, unknown>;
  readonly findings: readonly ReportedFinding[];
  readonly [fact: string]: unknown;
}
