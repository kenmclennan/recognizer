import { join } from "node:path";
import {
  type DescribeLog,
  type FiledRun,
  InvalidRequest,
  type Invocation,
  type KilledRun,
  KilledRunSettlement,
  type RepositoryRoot,
  RUN_LOG_KEEP,
  RunFileName,
  RunFileNames,
  RunId,
  type RunKind,
  type RunListing,
  RunListings,
  type RunLog,
  type RunLogRepository,
  type RunRead,
  type RunRecord,
  type SkippedRun,
} from "@recognizer/core";
import type { Io } from "../../cli.js";
import { validateRunRecord } from "../../log-document.js";
import { FilesystemFailure } from "./filesystem-failure.js";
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
    repository: RepositoryRoot,
    startedAt: number,
    by: string | undefined,
    invocation: Invocation,
    runId: string | undefined,
  ): RunLog {
    const root = repository.value;

    const log = openPhasedRunLog(
      this.io,
      root,
      startedAt,
      by,
      [...invocation.words],
      runId,
    );
    return {
      skip: (phase) => log.skip(phase),
      update: (phases) => log.update(phases),
      finish: (phases, failed) => log.finish(phases, failed),
      stop: (phases) => log.stop(phases),
      id: () => log.id() as string,
    };
  }

  openDescribe(
    repository: RepositoryRoot,
    startedAt: number,
    by: string | undefined,
    invocation: Invocation,
  ): DescribeLog {
    const root = repository.value;

    const log = openRunLog(this.io, root, "describe", startedAt, by, [
      ...invocation.words,
    ]);
    return {
      update: (entries) => log.update(entries),
      finish: (entries, crashed) => log.finish(entries, crashed),
      stop: (entries) => log.stop(entries),
    };
  }

  record(repository: RepositoryRoot, record: RunRecord): Error | null {
    const root = repository.value;
    const problem = writeRunLog(this.io, root, record);

    return problem === null ? null : new Error(problem);
  }

  list(
    repository: RepositoryRoot,
    kind?: RunKind,
  ): { runs: RunListing[]; skipped: SkippedRun[] } {
    const root = repository.value;

    const runs: RunListing[] = [];
    const skipped: SkippedRun[] = [];

    for (const id of RunFileNames.of(this.names(root)).runIds(kind)) {
      try {
        runs.push(
          RunListings.of(id, this.parsed(root, `${id}.json`)).listing(),
        );
      } catch (error) {
        skipped.push({ id, message: (error as Error).message });
      }
    }

    return { runs, skipped };
  }

  read(repository: RepositoryRoot, runId: RunId): RunRead {
    const root = repository.value;
    const id = runId.value;

    if (!this.io.exists(join(logDirectory(root), runId.fileName()))) {
      return { status: "missing" };
    }

    try {
      return {
        status: "found",
        run: { id, record: this.parsed(root, runId.fileName()) },
      };
    } catch (error) {
      return { status: "invalid", message: (error as Error).message };
    }
  }

  latest(repository: RepositoryRoot, kind?: RunKind): RunRead | null {
    const newest = this.list(repository, kind).runs[0];

    if (newest === undefined) {
      return null;
    }

    const id = RunId.parse(newest.id);

    return id === null ? { status: "not-an-id" } : this.read(repository, id);
  }

  recent(repository: RepositoryRoot): { name: string; record: RunRecord }[] {
    const root = repository.value;

    let names: string[];

    try {
      names = this.io
        .readDir(logDirectory(root))
        .map((entry) => entry.name)
        .filter((name) => RunFileName.of(name).isHistory())
        .sort()
        .reverse()
        .slice(0, RUN_LOG_KEEP);
    } catch (error) {
      if (!FilesystemFailure.of(error).isAbsentPath()) {
        throw error;
      }

      return [];
    }

    return names.flatMap((name) => {
      let text: string;

      try {
        text = this.io.readFile(join(logDirectory(root), name));
      } catch (error) {
        if (!FilesystemFailure.of(error).isAbsentPath()) {
          throw error;
        }

        return [];
      }

      if (text.length > CAP) {
        return [];
      }

      try {
        return [
          { name, record: runDomainOf(validateRunRecord(JSON.parse(text))) },
        ];
      } catch (error) {
        throw new InvalidRequest([
          `${join(logDirectory(root), name)} is not a run record: ${(error as Error).message}; fix or remove it`,
        ]);
      }
    });
  }

  settleKilled(repository: RepositoryRoot, killed: KilledRun): void {
    const root = repository.value;

    let open: FiledRun | null = null;

    try {
      open = KilledRunSettlement.of(killed).openScanIn(this.scans(root));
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
        runDocumentOf(
          KilledRunSettlement.of(killed).settledRecord(open.record, finished),
        ),
      );

      return;
    }

    placeRunLog(
      this.io,
      root,
      runDocumentOf(KilledRunSettlement.of(killed).killedRecord(finished)),
    );
  }

  private settledBefore(root: string, killed: KilledRun): boolean {
    try {
      return KilledRunSettlement.of(killed).settledBefore(this.scans(root));
    } catch {
      return false;
    }
  }

  private names(root: string): string[] {
    try {
      return this.io.readDir(logDirectory(root)).map((entry) => entry.name);
    } catch (error) {
      if (!FilesystemFailure.of(error).isAbsentPath()) {
        throw error;
      }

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
      .filter((name) => RunFileName.of(name).isScan())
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
