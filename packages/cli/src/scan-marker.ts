import type { Diagnosis } from "@recognizer/core";
import type { Io } from "./cli.js";
import validate from "./generated/scan-marker-validator.js";
import type { PhaseName } from "./run-log.js";
import { processScope } from "./stop-scope.js";

export const STARTED_BY_VARIABLE = "RECOGNIZER_STARTED_BY";
export const REFUSED_EXIT = 3;
export const CRASHED_EXIT = 2;
export const REASON_LIMIT = 8192;

export type MarkerOrigin = "cli" | "app";

export type ScanRunPhase =
  | "checking"
  | "refused"
  | "running"
  | "finished"
  | "failed"
  | "stopped";

export interface RunGap {
  id: string;
  line: string;
  needs: string[];
}

export interface RunFailure {
  sensor: string;
  suite: string | null;
  code: Diagnosis["code"] | null;
  reason: string;
}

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
  running(): void;
  refused(gaps: RunGap[], summary: RunSummary): void;
  end(exit: number, failure: RunFailure | null, summary: RunSummary): void;
  crashed(text: string): void;
  release(): void;
}

export type Acquired =
  | { ok: true; held: HeldMarker }
  | { ok: false; marker: ScanRunRecord; path: string };

const STOPPED_BY_SIGNAL = 143;

export function parseMarker(text: string): ScanRunRecord | null {
  let value: unknown;

  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }

  return validate(value) ? (value as unknown as ScanRunRecord) : null;
}

export function boundReason(text: string): string {
  const trimmed = text.trimEnd();

  if (trimmed.length <= REASON_LIMIT) {
    return trimmed;
  }

  let start = trimmed.length - REASON_LIMIT;
  const first = trimmed.charCodeAt(start);

  if (first >= 0xdc00 && first <= 0xdfff) {
    start += 1;
  }

  return trimmed.slice(start);
}

export function markerOrigin(io: Io): MarkerOrigin {
  return io.env(STARTED_BY_VARIABLE) === "app" ? "app" : "cli";
}

export function refusalText(marker: ScanRunRecord, path: string): string {
  const who = marker.started_by === "app" ? "the app" : "the command line";

  return `a scan is already running on ${marker.repository}: started from ${who} at ${marker.started_at}, process ${marker.pid}; remove ${path} if that process is not a scan\n`;
}

export function releaseHeldMarkers(exit: number = STOPPED_BY_SIGNAL): void {
  processScope.releaseMarkers(exit);
}

const RECYCLE_SLACK_SECONDS = 5;

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export function epochOfLstart(text: string): number | null {
  const words = text.split(/\s+/).filter((word) => word !== "");

  if (words.length !== 5) {
    return null;
  }

  const [, second, third, clock, year] = words as [
    string,
    string,
    string,
    string,
    string,
  ];
  const [monthWord, dayWord] = MONTHS.includes(second)
    ? [second, third]
    : [third, second];
  const month = MONTHS.indexOf(monthWord);
  const day = Number(dayWord);
  const parts = clock.split(":").map(Number);

  if (
    month === -1 ||
    !Number.isInteger(day) ||
    !/^\d+$/.test(year) ||
    parts.length !== 3 ||
    parts.some((part) => !Number.isInteger(part))
  ) {
    return null;
  }

  return (
    Date.UTC(
      Number(year),
      month,
      day,
      parts[0] as number,
      parts[1] as number,
      parts[2] as number,
    ) / 1000
  );
}

export function startedNoLaterThan(lstart: string, startedAt: string): boolean {
  const start = epochOfLstart(lstart);
  const recorded = Date.parse(startedAt);

  if (start === null || Number.isNaN(recorded)) {
    return true;
  }

  return start <= recorded / 1000 + RECYCLE_SLACK_SECONDS;
}

export function processIsTheScan(io: Io, record: ScanRunRecord): boolean {
  if (!io.pidAlive(record.pid)) {
    return false;
  }

  const result = io.run("env", [
    "TZ=UTC",
    "ps",
    "-o",
    "lstart=",
    "-p",
    String(record.pid),
  ]);

  if (!result.started || result.status !== 0) {
    return true;
  }

  return startedNoLaterThan(result.stdout.trim(), record.started_at);
}
