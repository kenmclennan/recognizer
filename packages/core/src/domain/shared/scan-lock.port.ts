import type { ScanEvent } from "../run/scan-event.event.js";
import type { ScanStatus } from "../run/scan-status.value-object.js";
import type { GapRecord } from "../sensing/gap.value-object.js";
import type { RepositoryRoot } from "./repository-root.value-object.js";
import type { RunFailure, RunSummary } from "./run-entry.value-object.js";

export interface HeldLock {
  readonly startedAt: number;
  readonly runId: string;
  append(event: ScanEvent): void;
  detected(languages: readonly string[]): void;
  running(): void;
  refused(gaps: GapRecord[], summary: RunSummary): void;
  end(exit: number, failure: RunFailure | null, summary: RunSummary): void;
  crashed(error: unknown): void;
  release(): void;
  awaitAnswer(): Promise<boolean>;
}

export type AcquiredLock =
  | { ok: true; lock: HeldLock }
  | { ok: false; text: string };

export interface LockDetails {
  readonly sensors: string[];
  readonly describe: boolean;
  readonly suites?: Record<string, string[]>;
}

export interface ScanLock {
  acquire(root: RepositoryRoot, details: LockDetails): AcquiredLock;
  status(root: RepositoryRoot): ScanStatus;
  detectedLanguages(root: RepositoryRoot): readonly string[] | null;
}
