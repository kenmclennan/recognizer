import {
  type ActiveRunRead,
  type ActiveRunRepository,
  type MarkerFacts,
  type ReadCursor,
  type RepositoryRoot,
  type RunReport,
  ScanRun,
} from "@recognizer/core";
import type { Io } from "../../cli.js";
import { errorText } from "../../errors.js";
import type { ScanRunRecord } from "../../scan-marker.js";
import { ProcessStartsAdapter } from "../plugins/process-starts-adapter.js";
import { markerFactsOf, reportOfLine } from "./progress-translator.js";
import { parseMarker } from "./scan-marker-translator.js";
import {
  appendedLines,
  endedAtFor,
  readRun,
  ScanRunMarker,
} from "./scan-run-io.js";
import { markerPath } from "./scan-run-paths.js";

export class ActiveRunAdapter implements ActiveRunRepository {
  constructor(private readonly io: Io) {}

  read(repository: RepositoryRoot, from: ReadCursor | null): ActiveRunRead {
    const root = repository.value;

    const path = markerPath(root);

    if (!this.io.exists(path)) {
      return { kind: "none" };
    }

    let record: ScanRunRecord | null;

    try {
      record = parseMarker(this.io.readFile(path));
    } catch (error) {
      return { kind: "unreadable", reason: errorText(error) };
    }

    if (record === null) {
      return {
        kind: "unreadable",
        reason: `${path} is not a valid scan marker`,
      };
    }

    const offset =
      from !== null && from.runId === record.run_id ? from.offset : 0;
    const tail = appendedLines(this.io, root, offset);
    const sensors = new Set(record.sensors);
    const reports: RunReport[] = [];

    for (const line of tail.lines) {
      const report = reportOfLine(line, sensors);

      if (report !== null) {
        reports.push(report);
      }
    }

    const active = ScanRun.of(record).isActive();
    const killed =
      active &&
      !ScanRun.of(record).isHeldBy(
        new ProcessStartsAdapter(this.io).startOf(record.pid),
      );
    const kind = killed ? "killed" : active ? "live" : "ended";
    const endedAt = killed
      ? endedAtFor(this.io, root, record)
      : record.ended_at;

    return {
      kind,
      record: markerFactsOf(record, endedAt),
      reports,
      offset: tail.offset,
    };
  }

  current(root: string): ScanRunRecord | null {
    return readRun(this.io, root);
  }

  appended(root: string, offset: number): { lines: string[]; offset: number } {
    return appendedLines(this.io, root, offset);
  }

  settleKilled(repository: RepositoryRoot, record: MarkerFacts): void {
    const root = repository.value;
    const runs = new ScanRunMarker(this.io);
    const current = runs.find(repository);

    if (current === null) {
      throw new Error(`the scan marker ${markerPath(root)} cannot be read`);
    }

    if (current.record.run_id !== record.runId || runs.isHeld(current)) {
      return;
    }

    runs.save(
      repository,
      current.settledKilled(endedAtFor(this.io, root, current.record)),
    );
  }
}
