import type { RepositoryRoot } from "../../src/domain/shared/repository-root.value-object.js";
import {
  type DescribeLog,
  type FiledRun,
  type Invocation,
  KILLED_REASON,
  type KilledRun,
  KilledRunSettlement,
  RUN_LOG_KEEP,
  type RunEntry,
  RunFileName,
  RunFileNames,
  RunId,
  type RunKind,
  type RunListing,
  RunListings,
  type RunLog,
  type RunLogRepository,
  type RunPhase,
  type RunRead,
  type RunRecord,
  type SkippedPhase,
  type SkippedRun,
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

  record(_root: RepositoryRoot, record: RunRecord): Error | null {
    this.add(record);

    return null;
  }

  list(
    _root: RepositoryRoot,
    kind?: RunKind,
  ): { runs: RunListing[]; skipped: SkippedRun[] } {
    const runs: RunListing[] = [];
    const skipped: SkippedRun[] = [];
    const names = [
      ...this.stored.map((one) => one.name),
      ...this.invalid.keys(),
    ];

    for (const id of RunFileNames.of(names).runIds(kind)) {
      const message = this.invalid.get(`${id}.json`);
      const found = this.stored.find((one) => one.name === `${id}.json`);

      if (message !== undefined) {
        skipped.push({ id, message });
      } else if (found !== undefined) {
        runs.push(RunListings.of(id, found.record).listing());
      }
    }

    return { runs, skipped };
  }

  read(_root: RepositoryRoot, runId: RunId): RunRead {
    const id = runId.value;
    const message = this.invalid.get(`${id}.json`);

    if (message !== undefined) {
      return { status: "invalid", message };
    }

    const found = this.stored.find((one) => one.name === `${id}.json`);

    return found === undefined
      ? { status: "missing" }
      : { status: "found", run: { id, record: found.record } };
  }

  latest(root: RepositoryRoot, kind?: RunKind): RunRead | null {
    const newest = this.list(root, kind).runs[0];

    if (newest === undefined) {
      return null;
    }

    const id = RunId.parse(newest.id);

    return id === null ? { status: "not-an-id" } : this.read(root, id);
  }

  recent(_root: RepositoryRoot): { name: string; record: RunRecord }[] {
    return this.stored
      .filter((one) => RunFileName.of(one.name).isHistory())
      .sort((left, right) => right.name.localeCompare(left.name))
      .slice(0, RUN_LOG_KEEP)
      .map(({ name, record }) => ({ name, record }));
  }

  settleKilled(_root: RepositoryRoot, killed: KilledRun): void {
    if (this.failSettles > 0) {
      this.failSettles -= 1;

      throw new Error("the log directory cannot be written");
    }

    this.settledKills.push(killed);

    const scans: FiledRun[] = this.stored
      .filter((one) => one.name.endsWith("-scan.json"))
      .sort((left, right) => right.name.localeCompare(left.name))
      .map((one) => ({ file: one.name, record: one.record }));
    const open = KilledRunSettlement.of(killed).openScanIn(scans);

    if (open === null && KilledRunSettlement.of(killed).settledBefore(scans)) {
      return;
    }

    const finished = new Date(0).toISOString();

    if (open === null) {
      this.add(KilledRunSettlement.of(killed).killedRecord(finished));

      return;
    }

    const stored = this.stored.find((one) => one.name === open.file);

    if (stored !== undefined) {
      stored.record = KilledRunSettlement.of(killed).settledRecord(
        open.record,
        finished,
      );
    }
  }

  private add(record: RunRecord): Stored {
    const name = RunFileNames.of(this.stored.map((one) => one.name)).placed(
      Date.parse(record.started),
      record.kind,
    ).text;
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
    _root: RepositoryRoot,
    startedAt: number,
    by: string | undefined,
    invocation: Invocation,
  ): DescribeLog {
    const run = {
      startedAt,
      by,
      invocation: [...invocation.words],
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
    _root?: RepositoryRoot,
    startedAt?: number,
    _by?: string,
    _invocation?: Invocation,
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
