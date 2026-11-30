import { basename, join } from "node:path";
import {
  type RunEntry as CoreRunEntry,
  type RunPhase as CoreRunPhase,
  type RunRecord as CoreRunRecord,
  expiredFileNames,
  finishedRecord,
  phasedRecord,
  placedFileName,
  type RunKind,
  runIdOfFileName,
  runningRecord,
  type SkippedPhase,
} from "@recognizer/core";
import type { Io } from "../../cli.js";
import { askedBy, type RunRecord } from "../../run-log.js";
import { ensureCacheIgnore } from "./cache-ignore.js";
import { runDocumentOf } from "./run-record-translator.js";

const RUN_LOG_FOLDER = [".recognizer", "cache", "log"];

export function logDirectory(root: string): string {
  return join(root, ...RUN_LOG_FOLDER);
}

export function runLogRelativePath(id: string): string {
  return join(...RUN_LOG_FOLDER, `${id}.json`);
}

export function placeRunLog(io: Io, root: string, record: RunRecord): string {
  const directory = logDirectory(root);
  let existing: string[];

  try {
    existing = io.readDir(directory).map((entry) => entry.name);
  } catch {
    existing = [];
  }

  const name = placedFileName(
    new Set(existing),
    Date.parse(record.started),
    record.kind,
  );
  const file = join(directory, name);

  writeAtomic(io, file, record);

  for (const expired of expiredFileNames([...existing, name])) {
    io.remove(join(directory, expired));
  }

  return file;
}

export function writeAtomic(io: Io, file: string, record: RunRecord): void {
  const temp = `${file}.tmp`;

  ensureCacheIgnore(io, temp);

  io.writeFile(temp, `${JSON.stringify(record, null, 2)}\n`);
  io.rename(temp, file);
}

export function writeRunLog(
  io: Io,
  root: string,
  record: CoreRunRecord,
): string | null {
  try {
    placeRunLog(io, root, runDocumentOf(record));

    return null;
  } catch (error) {
    return (error as Error).message;
  }
}

export interface OpenRunLog {
  update(entries: CoreRunEntry[]): void;
  finish(entries: CoreRunEntry[], crashed?: boolean): void;
  stop(entries: CoreRunEntry[]): void;
}

export interface OpenPhasedRunLog {
  id(): string | null;
  skip(skipped: SkippedPhase): void;
  update(phases: CoreRunPhase[]): void;
  finish(phases: CoreRunPhase[], refused?: boolean, analysisMs?: number): void;
  stop(phases: CoreRunPhase[], analysisMs?: number): void;
}

function openWriter(
  io: Io,
  root: string,
): { write: (record: CoreRunRecord) => void; id: () => string | null } {
  let file: string | null = null;
  let reported = false;

  const write = (record: CoreRunRecord) => {
    try {
      const document = runDocumentOf(record);

      if (file === null) {
        file = placeRunLog(io, root, document);
      } else {
        writeAtomic(io, file, document);
      }
    } catch (error) {
      if (!reported) {
        reported = true;
        io.stderr(`could not write run log: ${(error as Error).message}\n`);
      }
    }
  };

  return {
    write,
    id: () => (file === null ? null : runIdOfFileName(basename(file))),
  };
}

export function openPhasedRunLog(
  io: Io,
  root: string,
  startedAt: number,
  by: string | undefined,
  argv: string[],
  runId?: string,
): OpenPhasedRunLog {
  const { write, id } = openWriter(io, root);
  const asker = askedBy(io, by);
  const snapshot = (phases: CoreRunPhase[]): CoreRunPhase[] =>
    phases.map((one) => ({
      phase: one.phase,
      entries: [...one.entries],
      ...(one.duration_ms === undefined
        ? {}
        : { duration_ms: one.duration_ms }),
    }));

  const skipped: SkippedPhase[] = [];
  const record = (
    phases: CoreRunPhase[],
    finishedAt: number | null,
    rest: { refused?: boolean; analysisMs?: number; stopped?: boolean } = {},
  ) =>
    phasedRecord({
      startedAt,
      finishedAt,
      by: asker,
      arguments: argv,
      phases,
      skipped,
      ...rest,
      ...(runId === undefined ? {} : { runId }),
    });

  write(record([], null));

  return {
    id,
    skip: (one) => {
      skipped.push(one);
    },
    update: (phases) => write(record(snapshot(phases), null)),
    finish: (phases, refused = false, analysisMs) =>
      write(
        record(snapshot(phases), io.now(), {
          refused,
          ...(analysisMs === undefined ? {} : { analysisMs }),
        }),
      ),
    stop: (phases, analysisMs) =>
      write(
        record(snapshot(phases), io.now(), {
          stopped: true,
          ...(analysisMs === undefined ? {} : { analysisMs }),
        }),
      ),
  };
}

export function openRunLog(
  io: Io,
  root: string,
  kind: RunKind,
  startedAt: number,
  by: string | undefined,
  argv: string[],
): OpenRunLog {
  const { write } = openWriter(io, root);
  const asker = askedBy(io, by);
  const running = (entries: CoreRunEntry[]) =>
    runningRecord({ kind, startedAt, by: asker, arguments: argv, entries });
  const finished = (
    entries: CoreRunEntry[],
    rest: { crashed?: boolean; stopped?: boolean },
  ) =>
    finishedRecord({
      kind,
      startedAt,
      finishedAt: io.now(),
      by: asker,
      arguments: argv,
      entries,
      ...rest,
    });

  write(running([]));

  return {
    update: (entries) => write(running([...entries])),
    finish: (entries, crashed = false) => write(finished(entries, { crashed })),
    stop: (entries) => write(finished(entries, { stopped: true })),
  };
}
