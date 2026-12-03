import { TimedEntry } from "../run/run-record.value-object.js";
import type { DescribeResult } from "../run/scan-event.event.js";
import type { RunEntry } from "../shared/run-entry.value-object.js";
import { DescribeRun, LIMIT_STATUS } from "./describe-run.value-object.js";
import type { DescribeSubject } from "./describe-subject.value-object.js";
import type { CallResult } from "./describer.port.js";
import type { DescriberRef } from "./describer-ref.value-object.js";
import type { Responsibility } from "./responsibility.value-object.js";

export type DescribeSettlement =
  | { readonly kind: "ignored" }
  | {
      readonly kind: "described";
      readonly responsibility: Responsibility;
      readonly entry: RunEntry;
    }
  | {
      readonly kind: "failed";
      readonly reason: string;
      readonly entry: RunEntry;
      readonly stopsRun: boolean;
    };

export class DescribeBatch {
  static readonly UNREADABLE = "source could not be read";

  private readonly runs: DescribeRun[];
  private readonly queue: IterableIterator<[number, DescribeSubject]>;
  private readonly described: string[] = [];
  private readonly failed: { module: string; reason: string }[] = [];
  private readonly recorded: RunEntry[] = [];

  constructor(
    private readonly selected: readonly DescribeSubject[],
    private readonly concurrentRuns: number,
    private readonly describer: DescriberRef,
  ) {
    this.runs = [new DescribeRun(concurrentRuns)];
    this.queue = selected.entries();
  }

  get total(): number {
    return this.selected.length;
  }

  lanes(): number {
    return Math.max(1, Math.min(this.concurrentRuns, this.selected.length));
  }

  next(): [number, DescribeSubject] | null {
    if (this.run().stopped !== null) {
      return null;
    }

    const next = this.queue.next();

    return next.done ? null : next.value;
  }

  entries(): RunEntry[] {
    return [...this.recorded];
  }

  unreadable(subject: DescribeSubject): RunEntry {
    this.failed.push({ module: subject.id, reason: DescribeBatch.UNREADABLE });

    return this.record(
      TimedEntry.of(subject.id, {
        command: [],
        status: null,
        stderr: "",
        duration_ms: 0,
        reason: DescribeBatch.UNREADABLE,
      }).entry(),
    );
  }

  settle(
    subject: DescribeSubject,
    command: string[],
    durationMs: number,
    result: CallResult,
  ): DescribeSettlement {
    const reason = this.reasonOf(result, command[0] as string);

    if (this.run().stopped !== null && reason !== null) {
      return { kind: "ignored" };
    }

    const entry = this.record(
      TimedEntry.of(subject.id, {
        command,
        status: result.started ? result.status : null,
        stderr: result.stderr,
        duration_ms: durationMs,
        ...(reason === null ? {} : { reason }),
      }).entry(),
    );

    if (reason === null) {
      this.runs.push(this.run().succeeded());
      this.described.push(subject.id);

      return {
        kind: "described",
        entry,
        responsibility: {
          line: result.stdout.trim(),
          sourceHash: subject.hash as string,
          describer: this.describer.command,
          version: this.describer.version,
        },
      };
    }

    this.failed.push({ module: subject.id, reason });

    const limit = result.started && result.status === LIMIT_STATUS;

    this.runs.push(this.run().failed(subject.id, reason, limit));

    return {
      kind: "failed",
      reason,
      entry,
      stopsRun: this.run().stopped !== null,
    };
  }

  current(subjects: readonly DescribeSubject[]): number {
    const selected = new Set(this.selected.map((subject) => subject.id));

    return subjects.filter(
      (subject) =>
        !selected.has(subject.id) && subject.status.status === "current",
    ).length;
  }

  result(current: number, pruned: string[]): DescribeResult {
    const described = [...this.described].sort();
    const failed = [...this.failed].sort((left, right) =>
      left.module < right.module ? -1 : left.module > right.module ? 1 : 0,
    );

    return {
      described,
      failed,
      current,
      pruned,
      stopped: this.run().close(
        described,
        this.selected.map((subject) => subject.id),
        failed.map((one) => one.module),
      ),
    };
  }

  private run(): DescribeRun {
    return this.runs[this.runs.length - 1] as DescribeRun;
  }

  private record(entry: RunEntry): RunEntry {
    this.recorded.push(entry);

    return entry;
  }

  private reasonOf(result: CallResult, program: string): string | null {
    const stderr = result.stderr.trim();

    if (!result.started) {
      return stderr !== "" ? stderr : `describer did not start: ${program}`;
    }

    if (result.status !== 0) {
      return stderr !== ""
        ? stderr
        : `describer exited with status ${result.status}`;
    }

    const output = result.stdout.trim();

    if (output === "") {
      return stderr !== "" ? stderr : "describer printed nothing";
    }

    if (/[\r\n]/.test(output)) {
      return "describer printed more than one line";
    }

    return null;
  }
}
