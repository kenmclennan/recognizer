import type {
  MarkerOrigin,
  RunFailure,
  RunGap,
  ScanRunPhase,
  ScanRunRecord,
} from "@recognizer/core";
import type { Io } from "./cli.js";
import type { PhaseName } from "./run-log.js";

export type { MarkerOrigin, RunFailure, RunGap, ScanRunPhase, ScanRunRecord };

export const STARTED_BY_VARIABLE = "RECOGNIZER_STARTED_BY";

export interface RunSummary {
  commit: string | null;
  ran: PhaseName[];
}

export interface MarkerDetails {
  sensors: string[];
  describe: boolean;
  suites?: Record<string, string[]>;
}

export interface HeldMarker {
  readonly runId: string;
  readonly startedAt: string;
  readonly origin: MarkerOrigin;
  append(line: string): void;
  detected(languages: readonly string[]): void;
  running(): void;
  refused(gaps: RunGap[], summary: RunSummary): void;
  end(exit: number, failure: RunFailure | null, summary: RunSummary): void;
  crashed(text: string): void;
  release(): void;
}

export type Acquired =
  | { ok: true; held: HeldMarker }
  | { ok: false; marker: ScanRunRecord; path: string };

export function markerOrigin(io: Io): MarkerOrigin {
  return io.env(STARTED_BY_VARIABLE) === "app" ? "app" : "cli";
}

export function refusalText(marker: ScanRunRecord, path: string): string {
  const who = marker.started_by === "app" ? "the app" : "the command line";

  return `a scan is already running on ${marker.repository}: started from ${who} at ${marker.started_at}, process ${marker.pid}; remove ${path} if that process is not a scan\n`;
}
