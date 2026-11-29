import { join } from "node:path";
import {
  type DescribeLog,
  type FiledRun,
  isHistoryFileName,
  isRunId,
  isScanFileName,
  type KilledRun,
  killedRecord,
  openScanOf,
  RUN_LOG_KEEP,
  type RunKind,
  type RunListing,
  type RunLog,
  type RunLogRepository,
  type RunRead,
  type RunRecord,
  runIdsOf,
  runListingOf,
  type SkippedRun,
  settledBefore,
  settledRecord,
} from "@recognizer/core";
import type { Io } from "../../cli.js";
import { validateRunRecord } from "../../log-document.js";
import {
  logDirectory,
  openPhasedRunLog,
  openRunLog,
  placeRunLog,
  writeAtomic,
  writeRunLog,
} from "./run-log-files.js";
import { runDocumentOf, runDomainOf } from "./run-record-translator.js";

const CAP = 2 * 1024 * 1024;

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

  record(root: string, record: RunRecord): string | null {
    return writeRunLog(this.io, root, record);
  }

  list(
    root: string,
    kind?: RunKind,
  ): { runs: RunListing[]; skipped: SkippedRun[] } {
    const runs: RunListing[] = [];
    const skipped: SkippedRun[] = [];

    for (const id of runIdsOf(this.names(root), kind)) {
      try {
        runs.push(runListingOf(id, this.parsed(root, `${id}.json`)));
      } catch (error) {
        skipped.push({ id, message: (error as Error).message });
      }
    }

    return { runs, skipped };
  }

  read(root: string, id: string): RunRead {
    if (!isRunId(id)) {
      return { status: "not-an-id" };
    }

    if (!this.io.exists(join(logDirectory(root), `${id}.json`))) {
      return { status: "missing" };
    }

    try {
      return {
        status: "found",
        run: { id, record: this.parsed(root, `${id}.json`) },
      };
    } catch (error) {
      return { status: "invalid", message: (error as Error).message };
    }
  }

  latest(root: string, kind?: RunKind): RunRead | null {
    const newest = this.list(root, kind).runs[0];

    return newest === undefined ? null : this.read(root, newest.id);
  }

  recent(root: string): { name: string; record: RunRecord }[] {
    let names: string[];

    try {
      names = this.io
        .readDir(logDirectory(root))
        .map((entry) => entry.name)
        .filter(isHistoryFileName)
        .sort()
        .reverse()
        .slice(0, RUN_LOG_KEEP);
    } catch {
      return [];
    }

    return names.flatMap((name) => {
      try {
        const text = this.io.readFile(join(logDirectory(root), name));

        return text.length > CAP
          ? []
          : [
              {
                name,
                record: runDomainOf(validateRunRecord(JSON.parse(text))),
              },
            ];
      } catch {
        return [];
      }
    });
  }

  settleKilled(root: string, killed: KilledRun): void {
    let open: FiledRun | null = null;

    try {
      open = openScanOf(this.scans(root), killed);
    } catch {
      open = null;
    }

    if (open === null && this.settledBefore(root, killed)) {
      return;
    }

    const finished = new Date(this.io.now()).toISOString();

    if (open !== null) {
      writeAtomic(
        this.io,
        open.file,
        runDocumentOf(settledRecord(open.record, killed, finished)),
      );

      return;
    }

    placeRunLog(this.io, root, runDocumentOf(killedRecord(killed, finished)));
  }

  private settledBefore(root: string, killed: KilledRun): boolean {
    try {
      return settledBefore(this.scans(root), killed);
    } catch {
      return false;
    }
  }

  private names(root: string): string[] {
    try {
      return this.io.readDir(logDirectory(root)).map((entry) => entry.name);
    } catch {
      return [];
    }
  }

  private parsed(root: string, name: string): RunRecord {
    return runDomainOf(
      validateRunRecord(
        JSON.parse(this.io.readFile(join(logDirectory(root), name))),
      ),
    );
  }

  private scans(root: string): FiledRun[] {
    const directory = logDirectory(root);
    const names = this.io
      .readDir(directory)
      .map((entry) => entry.name)
      .filter(isScanFileName)
      .sort()
      .reverse();
    const found: FiledRun[] = [];

    for (const name of names) {
      try {
        found.push({
          file: join(directory, name),
          record: this.parsed(root, name),
        });
      } catch {}
    }

    return found;
  }
}
