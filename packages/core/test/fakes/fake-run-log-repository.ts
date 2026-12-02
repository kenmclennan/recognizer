import {
  type DescribeLog,
  type FiledRun,
  isHistoryFileName,
  KILLED_REASON,
  type KilledRun,
  killedRecord,
  openScanOf,
  placedFileName,
  RUN_LOG_KEEP,
  type RunEntry,
  RunId,
  type RunKind,
  type RunListing,
  type RunLog,
  type RunLogRepository,
  type RunPhase,
  type RunRead,
  type RunRecord,
  runIdsOf,
  runListingOf,
  type SkippedPhase,
  type SkippedRun,
  settledBefore,
  settledRecord,
} from "../../src/index.js";

interface Stored {
  name: string;
  record: RunRecord;
}

export class FakeRunLogRepository implements RunLogRepository {
  readonly runLogs: {
    startedAt: number | undefined;
    runId: string | undefined;
    skipped: SkippedPhase[];
    phases: RunPhase[];
    ended: "finish" | "stop" | null;
    failed: boolean;
    stops: number;
    finishes: number;
  }[] = [];

  readonly describeRuns: {
    startedAt: number;
    by: string | undefined;
    invocation: string[];
    updates: RunEntry[][];
    entries: RunEntry[];
    finished: boolean;
    crashed: boolean;
    stopped: boolean;
  }[] = [];

  failClose = false;
  failSettles = 0;

  readonly settledKills: KilledRun[] = [];

  readonly stored: Stored[] = [];

  readonly invalid = new Map<string, string>();

  get records(): {
    runId: string;
    outcome: "running" | "ok" | "failed" | "stopped";
    stopped: string[];
  }[] {
    return this.stored.flatMap(({ record }) =>
      record.run_id === undefined || record.kind !== "scan"
        ? []
        : [
            {
              runId: record.run_id,
              outcome: record.outcome,
              stopped: (record.phases ?? [])
                .flatMap((phase) => phase.entries)
                .filter((entry) => entry.reason === KILLED_REASON)
                .map((entry) => entry.name),
            },
          ],
    );
  }

  openRecord(runId: string): void {
    this.add(this.openScan(runId, 0));
  }

  record(_root: string, record: RunRecord): string | null {
    this.add(record);

    return null;
  }

  list(
    _root: string,
    kind?: RunKind,
  ): { runs: RunListing[]; skipped: SkippedRun[] } {
    const runs: RunListing[] = [];
    const skipped: SkippedRun[] = [];
    const names = [
      ...this.stored.map((one) => one.name),
      ...this.invalid.keys(),
    ];

    for (const id of runIdsOf(names, kind)) {
      const message = this.invalid.get(`${id}.json`);
      const found = this.stored.find((one) => one.name === `${id}.json`);

      if (message !== undefined) {
        skipped.push({ id, message });
      } else if (found !== undefined) {
        runs.push(runListingOf(id, found.record));
      }
    }

    return { runs, skipped };
  }

  read(_root: string, id: string): RunRead {
    if (!RunId.isValid(id)) {
      return { status: "not-an-id" };
    }

    const message = this.invalid.get(`${id}.json`);

    if (message !== undefined) {
      return { status: "invalid", message };
    }

    const found = this.stored.find((one) => one.name === `${id}.json`);

    return found === undefined
      ? { status: "missing" }
      : { status: "found", run: { id, record: found.record } };
  }

  latest(root: string, kind?: RunKind): RunRead | null {
    const newest = this.list(root, kind).runs[0];

    return newest === undefined ? null : this.read(root, newest.id);
  }

  recent(_root: string): { name: string; record: RunRecord }[] {
    return this.stored
      .filter((one) => isHistoryFileName(one.name))
      .sort((left, right) => right.name.localeCompare(left.name))
      .slice(0, RUN_LOG_KEEP)
      .map(({ name, record }) => ({ name, record }));
  }

  settleKilled(_root: string, killed: KilledRun): void {
    if (this.failSettles > 0) {
      this.failSettles -= 1;

      throw new Error("the log directory cannot be written");
    }

    this.settledKills.push(killed);

    const scans: FiledRun[] = this.stored
      .filter((one) => one.name.endsWith("-scan.json"))
      .sort((left, right) => right.name.localeCompare(left.name))
      .map((one) => ({ file: one.name, record: one.record }));
    const open = openScanOf(scans, killed);

    if (open === null && settledBefore(scans, killed)) {
      return;
    }

    const finished = new Date(0).toISOString();

    if (open === null) {
      this.add(killedRecord(killed, finished));

      return;
    }

    const stored = this.stored.find((one) => one.name === open.file);

    if (stored !== undefined) {
      stored.record = settledRecord(open.record, killed, finished);
    }
  }

  private add(record: RunRecord): Stored {
    const name = placedFileName(
      new Set(this.stored.map((one) => one.name)),
      Date.parse(record.started),
      record.kind,
    );
    const stored = { name, record };

    this.stored.push(stored);

    return stored;
  }

  private openScan(runId: string | undefined, startedAt: number): RunRecord {
    return {
      log_version: 1,
      kind: "scan",
      started: new Date(startedAt).toISOString(),
      finished: null,
      by: "tester",
      ...(runId === undefined ? {} : { run_id: runId }),
      arguments: ["scan"],
      outcome: "running",
      exit: 0,
      phases: [],
    };
  }

  openDescribe(
    _root: string,
    startedAt: number,
    by: string | undefined,
    invocation: string[],
  ): DescribeLog {
    const run = {
      startedAt,
      by,
      invocation,
      updates: [] as RunEntry[][],
      entries: [] as RunEntry[],
      finished: false,
      crashed: false,
      stopped: false,
    };

    this.describeRuns.push(run);

    return {
      update: (entries) => {
        run.updates.push([...entries]);
        run.entries = [...entries];
      },
      finish: (entries, crashed = false) => {
        if (crashed && this.failClose) {
          throw new Error("boom-close");
        }

        run.entries = [...entries];
        run.finished = true;
        run.crashed = crashed;
      },
      stop: (entries) => {
        run.entries = [...entries];
        run.finished = true;
        run.stopped = true;
      },
    };
  }

  open(
    _root?: string,
    startedAt?: number,
    _by?: string,
    _invocation?: string[],
    runId?: string,
  ): RunLog {
    const entry =
      runId === undefined
        ? undefined
        : this.add(this.openScan(runId, startedAt ?? 0));

    const record = {
      startedAt,
      runId,
      skipped: [] as SkippedPhase[],
      phases: [] as RunPhase[],
      ended: null as "finish" | "stop" | null,
      failed: false,
      stops: 0,
      finishes: 0,
    };

    this.runLogs.push(record);

    return {
      skip: (phase) => {
        record.skipped.push(phase);
      },
      update: (phases) => {
        record.phases = phases;
      },
      finish: (phases, failed) => {
        record.phases = phases;
        record.ended = "finish";
        record.failed = failed;
        record.finishes += 1;

        if (entry !== undefined) {
          entry.record = {
            ...entry.record,
            finished: new Date(0).toISOString(),
            outcome: failed ? "failed" : "ok",
            exit: failed ? 1 : 0,
          };
        }
      },
      stop: (phases) => {
        record.phases = phases;
        record.ended = "stop";
        record.stops += 1;

        if (entry !== undefined) {
          entry.record = {
            ...entry.record,
            finished: new Date(0).toISOString(),
            outcome: "stopped",
            exit: 1,
          };
        }
      },
      id: () => "log-1",
    };
  }
}
