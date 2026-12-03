import type { Diagnosis } from "../analysis/diagnosis.value-object.js";
import type { Finding } from "../analysis/finding.entity.js";

export interface UnknownFiles {
  readonly languages: readonly string[];
  readonly files: readonly string[];
}

export type SuiteStatus = "ok" | "failed" | "partial" | "never";

export interface SuiteResult {
  readonly name: string;
  readonly status: SuiteStatus;
  readonly ranAt: string | null;
  readonly reason?: string;
  readonly measured?: number;
  readonly total?: number;
  readonly ran?: boolean;
}

export interface SensorWork {
  readonly unit: string;
  readonly performed: number;
  readonly reused: number;
}

export interface SensorCounts {
  readonly measured: number;
  readonly total: number;
}

export interface SensorExclusion {
  readonly functions: number;
  readonly files: readonly string[];
}

export interface UnmeasuredPart {
  readonly part: string;
  readonly reason: string;
}

export interface SensorFindings {
  readonly sensor: { readonly name: string; readonly version: string };
  readonly commit: string;
  readonly modified: boolean;
  readonly settings: Readonly<Record<string, unknown>>;
  readonly reportedAt?: string;
  readonly stopped?: SensorCounts;
  readonly partial?: SensorCounts;
  readonly counts?: SensorCounts;
  readonly excluded?: SensorExclusion;
  readonly unowned?: SensorExclusion;
  readonly unmeasuredParts?: readonly UnmeasuredPart[];
  readonly unknownFiles?: UnknownFiles;
  readonly findings: readonly Finding[];
  readonly inputs?: Readonly<Record<string, string>>;
  readonly tests?: string;
  readonly suites?: readonly SuiteResult[];
  readonly work?: SensorWork;
  readonly diagnosis?: Diagnosis;
}

export type SensorFindingsHeader = Omit<SensorFindings, "findings" | "suites">;

export class RecordedRun {
  private constructor(
    readonly diagnosis: Diagnosis | undefined,
    readonly incomplete: boolean,
    readonly work: SensorWork | undefined,
  ) {}

  static of(document: SensorFindings): RecordedRun {
    return new RecordedRun(
      document.diagnosis,
      document.stopped !== undefined ||
        (document.suites ?? []).some(
          (suite) => suite.status === "partial" && suite.ran !== false,
        ),
      document.work,
    );
  }
}
