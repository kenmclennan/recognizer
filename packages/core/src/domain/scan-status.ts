export type ScanStatus =
  | { running: false }
  | {
      running: true;
      phase: string;
      sensors: string[];
      describe: boolean;
      startedBy: string;
      refusal?: string;
    };

export type ActiveScanStatus = Extract<ScanStatus, { running: true }>;

export function scanRefusalReason(status: ActiveScanStatus): string {
  return status.refusal ?? "a scan is already running";
}
