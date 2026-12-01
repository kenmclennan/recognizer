import type { PhaseName, RunFailure } from "../run-record.js";
import type { RunGap } from "./run.js";

export type MarkerOrigin = "cli" | "app";

export type ScanRunPhase =
  | "checking"
  | "refused"
  | "running"
  | "finished"
  | "failed"
  | "stopped";

export interface ScanRunRecord {
  version: 5;
  run_id: string;
  pid: number;
  pgid: number | null;
  started_at: string;
  started_by: MarkerOrigin;
  repository: string;
  sensors: string[];
  describe: boolean;
  suites: Record<string, string[]>;
  phase: ScanRunPhase;
  ended_at: string | null;
  exit: number | null;
  gaps: RunGap[];
  failure: RunFailure | null;
  commit: string | null;
  ran: PhaseName[] | null;
}
