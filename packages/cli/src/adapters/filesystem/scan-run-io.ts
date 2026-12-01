import { randomUUID } from "node:crypto";
import { boundReason } from "@recognizer/core";
import type { Io } from "../../cli.js";
import {
  type Acquired,
  CRASHED_EXIT,
  type HeldMarker,
  type MarkerDetails,
  markerOrigin,
  processIsTheScan,
  type ScanRunRecord,
} from "../../scan-marker.js";
import { processScope } from "../../stop-scope.js";
import { ensureCacheIgnore } from "./cache-ignore.js";
import { parseAnswer } from "./scan-answer-translator.js";
import { parseMarker } from "./scan-marker-translator.js";
import { answerPath, markerPath, progressPath } from "./scan-run-paths.js";

const ANSWER_POLL_MS = 250;

const GENERIC_REASON = "the scan ended on an error";

function readMarker(io: Io, path: string): ScanRunRecord | null {
  try {
    return parseMarker(io.readFile(path));
  } catch {
    return null;
  }
}

function liveOwner(io: Io, path: string): ScanRunRecord | null {
  if (!io.exists(path)) {
    return null;
  }

  const marker = readMarker(io, path);

  return marker !== null &&
    (marker.phase === "checking" || marker.phase === "running") &&
    io.pidAlive(marker.pid)
    ? marker
    : null;
}

export function readLiveMarker(io: Io, root: string): ScanRunRecord | null {
  const marker = liveOwner(io, markerPath(root));

  return marker !== null && processIsTheScan(io, marker) ? marker : null;
}

export function acquireMarker(
  io: Io,
  root: string,
  details: MarkerDetails,
): Acquired {
  const scope = io.scope ?? processScope;
  const path = markerPath(root);
  const progress = progressPath(root);

  ensureCacheIgnore(io, path);

  let record: ScanRunRecord = {
    version: 5,
    run_id: randomUUID(),
    pid: io.pid(),
    pgid: io.processGroup(io.pid()),
    started_at: new Date(io.now()).toISOString(),
    started_by: markerOrigin(io),
    repository: root,
    sensors: details.sensors,
    describe: details.describe,
    suites: details.suites ?? {},
    phase: "checking",
    ended_at: null,
    exit: null,
    gaps: [],
    failure: null,
    commit: null,
    ran: null,
  };
  const content = `${JSON.stringify(record, null, 2)}\n`;

  const refused = (): Acquired | null => {
    const owner = liveOwner(io, path);

    return owner === null ? null : { ok: false, marker: owner, path };
  };

  if (!io.createExclusive(path, content)) {
    const owner = refused();

    if (owner !== null) {
      return owner;
    }

    io.remove(progress);
    io.remove(answerPath(root));
    io.remove(path);

    if (!io.createExclusive(path, content)) {
      const raced = refused();

      if (raced !== null) {
        return raced;
      }

      throw new Error(`cannot take the scan marker ${path}`);
    }
  }

  io.writeFile(progress, "");

  const holdsRecord = (): boolean => {
    const current = readMarker(io, path);

    return current !== null && current.pid === record.pid;
  };

  const write = (changes: Partial<ScanRunRecord>) => {
    record = { ...record, ...changes };

    const temporary = `${path}.${record.pid}.tmp`;

    io.writeFile(temporary, `${JSON.stringify(record, null, 2)}\n`);
    io.rename(temporary, path);
  };

  const active = (): boolean =>
    (record.phase === "checking" || record.phase === "running") &&
    holdsRecord();

  let crash: string | null = null;

  const ended = (): string => new Date(io.now()).toISOString();

  const handle: HeldMarker = {
    runId: record.run_id,
    startedAt: record.started_at,
    origin: record.started_by,
    append: (line) => io.append(progress, line),
    running: () => {
      if (active()) {
        write({ phase: "running" });
      }
    },
    refused: (gaps, summary) => {
      if (active()) {
        write({
          phase: "refused",
          gaps,
          ended_at: ended(),
          exit: 4,
          commit: summary.commit,
          ran: summary.ran,
        });
      }
    },
    end: (exit, failure, summary) => {
      if (active()) {
        const recorded = { commit: summary.commit, ran: summary.ran };

        write(
          failure === null && exit === 0
            ? { phase: "finished", ended_at: ended(), exit, ...recorded }
            : {
                phase: "failed",
                ended_at: ended(),
                exit,
                failure:
                  failure === null
                    ? null
                    : { ...failure, reason: boundReason(failure.reason) },
                ...recorded,
              },
        );
      }
    },
    crashed: (text) => {
      crash = text;
    },
    release: () => {
      scope.markers.delete(handle);

      if (active()) {
        write({
          phase: "failed",
          ended_at: ended(),
          exit: CRASHED_EXIT,
          failure: {
            sensor: "scan",
            suite: null,
            code: null,
            reason: boundReason(crash ?? GENERIC_REASON),
          },
        });
      }
    },
  };

  scope.markers.set(handle, (exit) => {
    if (active()) {
      write({ phase: "stopped", ended_at: ended(), exit });
    }
  });

  return { ok: true, held: handle };
}

export function endedAtFor(
  io: Io,
  root: string,
  record: ScanRunRecord,
): string {
  const modified = io.modified?.(progressPath(root)) ?? null;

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

  if (
    (record.phase !== "checking" && record.phase !== "running") ||
    processIsTheScan(io, record)
  ) {
    return record;
  }

  return {
    ...record,
    phase: "stopped",
    ended_at: endedAtFor(io, root, record),
  };
}

export function settleKilledMarker(
  io: Io,
  root: string,
  runId: string,
): "settled" | "not-owned" {
  const path = markerPath(root);
  const current = parseMarker(io.readFile(path));

  if (current === null) {
    throw new Error(`the scan marker ${path} cannot be read`);
  }

  if (
    current.run_id !== runId ||
    (current.phase !== "checking" && current.phase !== "running") ||
    processIsTheScan(io, current)
  ) {
    return "not-owned";
  }

  const settled: ScanRunRecord = {
    ...current,
    phase: "stopped",
    ended_at: endedAtFor(io, root, current),
  };
  const temporary = `${path}.settle.tmp`;

  ensureCacheIgnore(io, temporary);

  io.writeFile(temporary, `${JSON.stringify(settled, null, 2)}\n`);
  io.rename(temporary, path);

  return "settled";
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
  } catch {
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
  } catch {
    return null;
  }

  io.remove(path);

  const answer = parseAnswer(text);

  return answer !== null && answer.run_id === runId ? answer.describe : null;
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
