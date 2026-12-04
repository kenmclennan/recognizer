import type {
  AcquiredLock,
  GapRecord,
  HeldLock,
  LockDetails,
  RepositoryRoot,
  RunFailure,
  RunSummary,
  ScanEvent,
  ScanLock,
  ScanStatus,
} from "../../src/index.js";

export interface LockRecord {
  phase: "checking" | "running" | "refused" | "finished" | "failed";
  sensors: string[];
  describe: boolean;
  released: boolean;
  events: ScanEvent[];
  crashed: unknown;
  failure: RunFailure | null;
  languages: string[] | null;
}

export class FakeScanLock implements ScanLock {
  startedAt = 0;
  runId = "fake-run";
  lastLanguages: string[] | null = null;

  readonly locks: LockRecord[] = [];
  private holder: LockRecord | null = null;

  acquire(_root: RepositoryRoot, details: LockDetails): AcquiredLock {
    if (this.holder !== null && !this.holder.released) {
      return {
        ok: false,
        text: `a scan is already running on the repository (${this.holder.phase})\n`,
      };
    }

    const record: LockRecord = {
      phase: "checking",
      sensors: details.sensors,
      describe: details.describe,
      released: false,
      events: [],
      crashed: null,
      failure: null,
      languages: null,
    };
    const lock: HeldLock = {
      startedAt: this.startedAt,
      runId: this.runId,
      append: (event) => {
        record.events.push(event);
      },
      detected: (languages) => {
        record.languages = [...languages];
      },
      running: () => {
        record.phase = "running";
      },
      refused: (_gaps: GapRecord[], _summary: RunSummary) => {
        record.phase = "refused";
      },
      end: (exit: number, failure: RunFailure | null) => {
        record.failure = failure;
        record.phase = exit === 0 ? "finished" : "failed";
      },
      crashed: (error) => {
        record.crashed = error;
      },
      release: () => {
        record.released = true;
      },
      awaitAnswer: () => Promise.resolve(true),
    };

    this.locks.push(record);
    this.holder = record;

    return { ok: true, lock };
  }

  detectedLanguages(): readonly string[] | null {
    return this.holder?.languages ?? this.lastLanguages;
  }

  status(): ScanStatus {
    const record = this.holder;

    return record === null || record.released
      ? { running: false }
      : {
          running: true,
          phase: record.phase,
          sensors: record.sensors,
          describe: record.describe,
          startedBy: "cli",
        };
  }
}
