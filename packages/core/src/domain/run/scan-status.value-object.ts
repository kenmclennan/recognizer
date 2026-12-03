export type ScanStatus =
  | { readonly running: false }
  | {
      readonly running: true;
      readonly phase: string;
      readonly sensors: readonly string[];
      readonly describe: boolean;
      readonly startedBy: string;
      readonly refusal?: string;
    };

export type ActiveScanStatus = Extract<ScanStatus, { running: true }>;

export class ScanInProgress {
  constructor(private readonly status: ActiveScanStatus) {}

  refusalReason(): string {
    return this.status.refusal ?? "a scan is already running";
  }
}
