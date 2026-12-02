export interface StagedScan {
  language: string;
  text: string;
}

export interface ScanStaging {
  stage(input: {
    scans: StagedScan[];
    policyText: string | null;
  }): string | null;
  discard(root: string): void;
}
