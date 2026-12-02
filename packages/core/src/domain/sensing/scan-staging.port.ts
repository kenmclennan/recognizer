import type { RepositoryRoot } from "../shared/repository-root.value-object.js";

export interface StagedScan {
  readonly language: string;
  readonly text: string;
}

export interface ScanStaging {
  stage(input: {
    scans: StagedScan[];
    policyText: string | null;
  }): RepositoryRoot | null;
  discard(root: RepositoryRoot): void;
}
