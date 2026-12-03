import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import {
  type AcquiredLock,
  type HeldLock,
  type LockDetails,
  type RepositoryRoot,
  type ScanLock,
  ScanRun,
  ScanRunHoldService,
  type ScanStatus,
} from "@recognizer/core";
import type { Io } from "../../cli.js";
import { errorText } from "../../errors.js";
import {
  type HeldMarker,
  markerOrigin,
  refusalText,
  type ScanRunRecord,
} from "../../scan-marker.js";
import { fileLine } from "../../scan-wire.js";
import { processScope } from "../../stop-scope.js";
import { ensureCacheIgnore } from "./cache-ignore.js";
import {
  awaitDescribeAnswer,
  readLiveMarker,
  readRun,
  ScanRunMarker,
} from "./scan-run-io.js";
import {
  ANSWER_FILE,
  answerPath,
  markerPath,
  progressPath,
} from "./scan-run-paths.js";

export class ScanLockAdapter implements ScanLock {
  constructor(private readonly io: Io) {}

  acquire(repository: RepositoryRoot, details: LockDetails): AcquiredLock {
    const root = repository.value;

    const runs = new ScanRunMarker(this.io);
    const run = ScanRun.open({
      runId: randomUUID(),
      pid: this.io.pid(),
      pgid: this.io.processGroup(this.io.pid()),
      startedAt: new Date(this.io.now()).toISOString(),
      startedBy: markerOrigin(this.io),
      repository: root,
      sensors: details.sensors,
      describe: details.describe,
      suites: details.suites ?? {},
    });
    const added = runs.add(repository, run);

    if (!added.added) {
      return {
        ok: false,
        text: refusalText(added.holder.record, markerPath(root)),
      };
    }

    const hold = new ScanRunHoldService(repository, run, {
      runs,
      clock: { now: () => this.io.now() },
    });
    const scope = this.io.scope ?? processScope;
    const held: HeldMarker = {
      runId: run.record.run_id,
      startedAt: run.record.started_at,
      origin: run.record.started_by,
      append: (line) => this.io.append(progressPath(root), line),
      running: () => hold.running(),
      refused: (gaps, summary) => hold.refused(gaps, summary),
      end: (exit, failure, summary) => hold.end(exit, failure, summary),
      crashed: (text) => hold.crashed(text),
      release: () => {
        scope.markers.delete(held);
        hold.release();
      },
    };

    scope.markers.set(held, (exit) => hold.stopped(exit));

    const lock: HeldLock = {
      startedAt: Date.parse(held.startedAt),
      runId: held.runId,
      append: (event) => {
        const line = fileLine(event);

        if (line !== null) {
          held.append(line);
        }
      },
      running: () => held.running(),
      refused: (gaps, summary) => held.refused(gaps, summary),
      end: (exit, failure, summary) => held.end(exit, failure, summary),
      crashed: (error) => held.crashed(errorText(error)),
      release: () => held.release(),
      awaitAnswer: async () => {
        const describe = await awaitDescribeAnswer(this.io, root, held);

        return describe;
      },
    };

    return { ok: true, lock };
  }

  status(repository: RepositoryRoot): ScanStatus {
    const root = repository.value;

    const marker = readLiveMarker(this.io, root);

    return marker === null
      ? { running: false }
      : {
          running: true,
          refusal: refusalText(marker, markerPath(root)),
          phase: marker.phase,
          sensors: marker.sensors,
          describe: marker.describe,
          startedBy: marker.started_by,
        };
  }

  refusal(root: string, run: ScanRunRecord): string {
    return refusalText(run, markerPath(root));
  }

  answer(root: string, describe: boolean): void {
    const run = readRun(this.io, root);

    if (run === null || !ScanRun.of(run).acceptsAnswer()) {
      throw new Error("no scan is waiting for an answer");
    }

    const path = answerPath(root);

    if (this.io.exists(path)) {
      try {
        const existing = JSON.parse(this.io.readFile(path)) as {
          run_id?: unknown;
        };

        if (existing.run_id === run.run_id) {
          throw new Error("this scan was already answered");
        }
      } catch (error) {
        if ((error as Error).message === "this scan was already answered") {
          throw error;
        }
      }
    }

    const temporary = `${join(dirname(path), ANSWER_FILE)}.${process.pid}.tmp`;

    ensureCacheIgnore(this.io, temporary);

    this.io.writeFile(
      temporary,
      `${JSON.stringify({ version: 1, run_id: run.run_id, describe })}\n`,
    );
    this.io.rename(temporary, path);
  }
}
