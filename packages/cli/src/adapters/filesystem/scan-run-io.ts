import {
  type RepositoryRoot,
  ScanRun,
  type ScanRunAddition,
  type ScanRunRepository,
} from "@recognizer/core";
import type { Io } from "../../cli.js";
import type { HeldMarker, ScanRunRecord } from "../../scan-marker.js";
import { ProcessStartsAdapter } from "../plugins/process-starts-adapter.js";
import { ensureCacheIgnore } from "./cache-ignore.js";
import { FilesystemFailure } from "./filesystem-failure.js";
import { parseAnswer } from "./scan-answer-translator.js";
import { parseMarker } from "./scan-marker-translator.js";
import { answerPath, markerPath, progressPath } from "./scan-run-paths.js";

const ANSWER_POLL_MS = 250;

function isHeld(io: Io, record: ScanRunRecord): boolean {
  return ScanRun.of(record).isHeldBy(
    new ProcessStartsAdapter(io).startOf(record.pid),
  );
}

function readMarker(io: Io, path: string): ScanRunRecord | null {
  let text: string;

  try {
    text = io.readFile(path);
  } catch (error) {
    if (!FilesystemFailure.of(error).isAbsentPath()) {
      throw error;
    }

    return null;
  }

  return parseMarker(text, path);
}

function liveOwner(io: Io, path: string): ScanRunRecord | null {
  if (!io.exists(path)) {
    return null;
  }

  const marker = readMarker(io, path);

  return marker !== null &&
    ScanRun.of(marker).isLiveOwner(
      io.pidAlive(marker.pid) ? { kind: "unknown" } : { kind: "gone" },
    )
    ? marker
    : null;
}

export function readLiveMarker(io: Io, root: string): ScanRunRecord | null {
  const marker = liveOwner(io, markerPath(root));

  return marker !== null && isHeld(io, marker) ? marker : null;
}

export class ScanRunMarker implements ScanRunRepository {
  constructor(private readonly io: Io) {}

  add(repository: RepositoryRoot, run: ScanRun): ScanRunAddition {
    const root = repository.value;
    const path = markerPath(root);
    const content = `${JSON.stringify(run.record, null, 2)}\n`;

    ensureCacheIgnore(this.io, path);

    if (!this.io.createExclusive(path, content)) {
      const owner = liveOwner(this.io, path);

      if (owner !== null) {
        return { added: false, holder: ScanRun.of(owner) };
      }

      this.io.remove(progressPath(root));
      this.io.remove(answerPath(root));
      this.io.remove(path);

      if (!this.io.createExclusive(path, content)) {
        const raced = liveOwner(this.io, path);

        if (raced !== null) {
          return { added: false, holder: ScanRun.of(raced) };
        }

        throw new Error(`cannot take the scan marker ${path}`);
      }
    }

    this.io.writeFile(progressPath(root), "");

    return { added: true };
  }

  isHeld(run: ScanRun): boolean {
    return isHeld(this.io, run.record);
  }

  find(repository: RepositoryRoot): ScanRun | null {
    const record = readMarker(this.io, markerPath(repository.value));

    return record === null ? null : ScanRun.of(record);
  }

  save(repository: RepositoryRoot, run: ScanRun): void {
    const path = markerPath(repository.value);
    const stored = this.find(repository);

    if (stored === null || !stored.isSameRun(run)) {
      return;
    }

    const temporary = `${path}.${this.io.pid()}.tmp`;

    ensureCacheIgnore(this.io, temporary);

    this.io.writeFile(temporary, `${JSON.stringify(run.record, null, 2)}\n`);
    this.io.rename(temporary, path);
  }
}

export function endedAtFor(
  io: Io,
  root: string,
  record: ScanRunRecord,
): string {
  const modified = io.modified(progressPath(root));

  return modified === null
    ? record.started_at
    : new Date(Math.floor(modified / 1000) * 1000).toISOString();
}

export function readRun(io: Io, root: string): ScanRunRecord | null {
  const path = markerPath(root);

  if (!io.exists(path)) {
    return null;
  }

  const record = readMarker(io, path);

  if (record === null) {
    return null;
  }

  if (!ScanRun.of(record).isActive() || isHeld(io, record)) {
    return record;
  }

  return ScanRun.of(record).settledKilled(endedAtFor(io, root, record)).record;
}

export function appendedLines(
  io: Io,
  root: string,
  offset: number,
): { lines: string[]; offset: number } {
  const path = progressPath(root);

  if (!io.exists(path)) {
    return { lines: [], offset };
  }

  let bytes: Buffer;

  try {
    bytes = io.readBytes(path);
  } catch (error) {
    if (!FilesystemFailure.of(error).isAbsentPath()) {
      throw error;
    }

    return { lines: [], offset };
  }

  const from = bytes.length < offset ? 0 : offset;
  const tail = bytes.subarray(from);
  const end = tail.lastIndexOf(0x0a);

  if (end === -1) {
    return { lines: [], offset: from };
  }

  const lines = tail
    .subarray(0, end)
    .toString("utf8")
    .split("\n")
    .filter((line) => line.trim() !== "");

  return { lines, offset: from + end + 1 };
}

function takeAnswer(io: Io, path: string, runId: string): boolean | null {
  if (!io.exists(path)) {
    return null;
  }

  let text: string;

  try {
    text = io.readFile(path);
  } catch (error) {
    if (!FilesystemFailure.of(error).isAbsentPath()) {
      throw error;
    }

    return null;
  }

  const answer = parseAnswer(text, path);

  io.remove(path);

  return answer.run_id === runId ? answer.describe : null;
}

export async function awaitDescribeAnswer(
  io: Io,
  root: string,
  held: HeldMarker,
): Promise<boolean> {
  const path = answerPath(root);
  const controller = new AbortController();
  let typed: boolean | null = null;
  let hearing: Promise<void> | null = null;

  if (held.origin === "cli") {
    hearing = io.readLine(controller.signal).then((line) => {
      if (!controller.signal.aborted) {
        typed = line?.trim() === "describe";
      }
    });
  }

  try {
    for (;;) {
      const filed = takeAnswer(io, path, held.runId);

      if (filed !== null) {
        return filed;
      }

      if (typed !== null) {
        return typed;
      }

      await Promise.race(
        hearing === null
          ? [io.wait(ANSWER_POLL_MS)]
          : [io.wait(ANSWER_POLL_MS), hearing],
      );
    }
  } finally {
    controller.abort();
  }
}
