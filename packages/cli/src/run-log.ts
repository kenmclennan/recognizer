import { basename, join } from "node:path";
import {
  askerOf,
  type RunEntry as CoreRunEntry,
  type RunPhase as CoreRunPhase,
  type RunRecord as CoreRunRecord,
  type EntrySuite,
  type EntryWork,
  expiredFileNames,
  finishedRecord,
  isRunFileName,
  isRunId,
  type PhaseName,
  phasedRecord,
  placedFileName,
  type RunKind,
  runIdOfFileName,
  runningRecord,
  type SkippedPhase,
} from "@recognizer/core";
import type { DocumentDiagnosis } from "./adapters/filesystem/findings-document-types.js";
import { runDocumentOf } from "./adapters/filesystem/run-record-translator.js";
import type { Io } from "./cli.js";
import { InputError } from "./errors.js";
import { validateRunRecord } from "./log-document.js";

export type { EntrySuite, EntryWork, PhaseName, RunKind, SkippedPhase };

export interface RunEntry {
  name: string;
  command: string[];
  status: number | null;
  outcome: "ok" | "failed" | "stopped";
  duration_ms: number;
  reason?: string;
  diagnosis?: DocumentDiagnosis;
  stderr: string;
  stderr_truncated?: true;
  modules?: number;
  fixed_ms?: number;
  incomplete?: true;
  work?: EntryWork;
  suites?: EntrySuite[];
}

export type RecordedPhaseName = PhaseName | "structure";

export interface RunPhase {
  phase: RecordedPhaseName;
  entries: RunEntry[];
  duration_ms?: number;
}

export interface RunRecord {
  log_version: 1;
  kind: RunKind;
  started: string;
  finished: string | null;
  by: string;
  run_id?: string;
  arguments: string[];
  outcome: "ok" | "failed" | "running" | "stopped";
  exit: 0 | 1;
  entries?: RunEntry[];
  phases?: RunPhase[];
  skipped?: SkippedPhase[];
  structure_ms?: number;
}

export function entriesOf(record: RunRecord): RunEntry[] {
  return (
    record.phases?.flatMap((phase) => phase.entries) ?? record.entries ?? []
  );
}

export interface RunSummary {
  id: string;
  kind: RunKind;
  started: string;
  finished: string | null;
  by: string;
  outcome: "ok" | "failed" | "running" | "stopped";
  entries: number;
  failed: number;
}

const RECYCLE_SLACK_MS = 5000;

export function logDirectory(root: string): string {
  return join(root, ".recognizer", "cache", "log");
}

export function askedBy(io: Io, by: string | undefined): string {
  return askerOf(by, io.env("USER"), io.env("LOGNAME"));
}

export function requireBy(by: string | undefined): void {
  if (by !== undefined && by.trim() === "") {
    throw new InputError(["--by needs a name"]);
  }
}

function placeRunLog(io: Io, root: string, record: RunRecord): string {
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

function writeAtomic(io: Io, file: string, record: RunRecord): void {
  const temp = `${file}.tmp`;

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

export function recordRun(io: Io, root: string, record: CoreRunRecord): void {
  const problem = writeRunLog(io, root, record);

  if (problem !== null) {
    io.stderr(`could not write run log: ${problem}\n`);
  }
}

function summarise(id: string, record: RunRecord): RunSummary {
  return {
    id,
    kind: record.kind,
    started: record.started,
    finished: record.finished,
    by: record.by,
    outcome: record.outcome,
    entries: entriesOf(record).length,
    failed: entriesOf(record).filter((entry) => entry.outcome === "failed")
      .length,
  };
}

export function listRuns(
  io: Io,
  root: string,
  kind?: RunKind,
): { runs: RunSummary[]; skipped: { id: string; message: string }[] } {
  let names: string[];

  try {
    names = io
      .readDir(logDirectory(root))
      .map((entry) => entry.name)
      .filter(isRunFileName)
      .sort()
      .reverse();
  } catch {
    names = [];
  }

  const runs: RunSummary[] = [];
  const skipped: { id: string; message: string }[] = [];

  for (const name of names) {
    const id = name.slice(0, -".json".length);

    if (kind !== undefined && !id.endsWith(`-${kind}`)) {
      continue;
    }

    try {
      const record = validateRunRecord(
        JSON.parse(io.readFile(join(logDirectory(root), name))),
      );

      runs.push(summarise(id, record));
    } catch (error) {
      skipped.push({ id, message: (error as Error).message });
    }
  }

  return { runs, skipped };
}

export function readRun(
  io: Io,
  root: string,
  id: string,
): { id: string } & RunRecord {
  if (!isRunId(id)) {
    throw new InputError([`not a run id: ${id}`]);
  }

  const file = join(logDirectory(root), `${id}.json`);

  if (!io.exists(file)) {
    throw new InputError([`no such run: ${id}`]);
  }

  try {
    return { id, ...validateRunRecord(JSON.parse(io.readFile(file))) };
  } catch (error) {
    throw new InputError([
      `run ${id} is not valid: ${(error as Error).message}`,
    ]);
  }
}

export function latestRun(
  io: Io,
  root: string,
  kind?: RunKind,
): ({ id: string } & RunRecord) | null {
  const { runs } = listRuns(io, root, kind);
  const newest = runs[0];

  return newest === undefined ? null : readRun(io, root, newest.id);
}

export interface KilledRunDetails {
  runId: string;
  startedAt: string;
  startedBy: string;
  running: string[];
}

const KILLED_REASON = "the run was killed outright";

function stoppedEntry(name: string): RunEntry {
  return {
    name,
    command: [],
    status: null,
    outcome: "stopped",
    duration_ms: 0,
    reason: KILLED_REASON,
    stderr: "",
  };
}

function withStoppedEntries(phases: RunPhase[], names: string[]): RunPhase[] {
  const has = (phase: RunPhase, name: string) =>
    phase.entries.some((entry) => entry.name === name);
  const fresh = names.filter(
    (name) => !phases.some((phase) => has(phase, name)),
  );

  if (fresh.length === 0) {
    return phases;
  }

  const entries = fresh.map(stoppedEntry);
  const sense = phases.find((phase) => phase.phase === "sense");

  return sense === undefined
    ? [...phases, { phase: "sense", entries }]
    : phases.map((phase) =>
        phase === sense
          ? { ...phase, entries: [...phase.entries, ...entries] }
          : phase,
      );
}

function scanRecords(
  io: Io,
  root: string,
): { file: string; record: RunRecord }[] {
  const directory = logDirectory(root);
  const names = io
    .readDir(directory)
    .map((entry) => entry.name)
    .filter((name) => isRunFileName(name) && name.endsWith("-scan.json"))
    .sort()
    .reverse();
  const found: { file: string; record: RunRecord }[] = [];

  for (const name of names) {
    const file = join(directory, name);

    try {
      found.push({
        file,
        record: validateRunRecord(JSON.parse(io.readFile(file))),
      });
    } catch {}
  }

  return found;
}

function isOpenScan(record: RunRecord): boolean {
  return (
    record.kind === "scan" &&
    record.outcome === "running" &&
    record.finished === null
  );
}

function openScanRecord(
  io: Io,
  root: string,
  killed: KilledRunDetails,
): { file: string; record: RunRecord } | null {
  const records = scanRecords(io, root);
  const named = records.find(
    (one) => one.record.run_id === killed.runId && isOpenScan(one.record),
  );

  if (named !== undefined) {
    return named;
  }

  const earliest = Date.parse(killed.startedAt) - RECYCLE_SLACK_MS;

  return (
    records.find(
      (one) =>
        one.record.run_id === undefined &&
        Date.parse(one.record.started) >= earliest &&
        isOpenScan(one.record),
    ) ?? null
  );
}

function settledBefore(
  io: Io,
  root: string,
  killed: KilledRunDetails,
): boolean {
  const started = Date.parse(killed.startedAt);
  const stopped = (record: RunRecord) =>
    record.kind === "scan" &&
    record.outcome === "stopped" &&
    record.exit === 1 &&
    record.finished !== null;

  try {
    const records = scanRecords(io, root).map((one) => one.record);

    return (
      records.some(
        (record) => record.run_id === killed.runId && stopped(record),
      ) ||
      records.some(
        (record) =>
          record.run_id === undefined &&
          stopped(record) &&
          Math.abs(Date.parse(record.started) - started) <= RECYCLE_SLACK_MS,
      )
    );
  } catch {
    return false;
  }
}

export function settleKilledRun(
  io: Io,
  root: string,
  killed: KilledRunDetails,
): void {
  let open: { file: string; record: RunRecord } | null = null;

  try {
    open = openScanRecord(io, root, killed);
  } catch {
    open = null;
  }

  if (open === null && settledBefore(io, root, killed)) {
    return;
  }

  const finished = new Date(io.now()).toISOString();

  if (open !== null) {
    writeAtomic(io, open.file, {
      ...open.record,
      finished,
      outcome: "stopped",
      exit: 1,
      phases: withStoppedEntries(open.record.phases ?? [], killed.running),
    });

    return;
  }

  const record: RunRecord = {
    log_version: 1,
    kind: "scan",
    started: killed.startedAt,
    finished,
    by: askerOf(killed.startedBy, undefined, undefined),
    run_id: killed.runId,
    arguments: ["scan"],
    outcome: "stopped",
    exit: 1,
    phases: withStoppedEntries([], killed.running),
  };

  placeRunLog(io, root, record);
}
