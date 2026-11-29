import type {
  DescribeLog,
  KilledRun,
  RunLog,
  RunLogRepository,
} from "@recognizer/core";
import type { Io } from "../../cli.js";
import {
  openPhasedRunLog,
  openRunLog,
  settleKilledRun,
} from "../../run-log.js";

export class RunLogAdapter implements RunLogRepository {
  constructor(private readonly io: Io) {}

  open(
    root: string,
    startedAt: number,
    by: string | undefined,
    invocation: string[],
    runId: string | undefined,
  ): RunLog {
    const log = openPhasedRunLog(
      this.io,
      root,
      startedAt,
      by,
      invocation,
      runId,
    );
    return {
      skip: (phase) => log.skip(phase),
      update: (phases) => log.update(phases),
      finish: (phases, failed, analysisMs) =>
        log.finish(phases, failed, analysisMs),
      stop: (phases, analysisMs) => log.stop(phases, analysisMs),
      id: () => log.id() as string,
    };
  }

  openDescribe(
    root: string,
    startedAt: number,
    by: string | undefined,
    invocation: string[],
  ): DescribeLog {
    const log = openRunLog(
      this.io,
      root,
      "describe",
      startedAt,
      by,
      invocation,
    );
    return {
      update: (entries) => log.update(entries),
      finish: (entries, crashed) => log.finish(entries, crashed),
      stop: (entries) => log.stop(entries),
    };
  }

  settleKilled(root: string, killed: KilledRun): void {
    settleKilledRun(this.io, root, killed);
  }
}
