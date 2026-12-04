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

export interface DescribeTurn {
  readonly batch: DescribeBatch;
  readonly index: number;
  readonly subject: DescribeSubject;
}

export interface Settled {
  readonly batch: DescribeBatch;
  readonly settlement: DescribeSettlement;
}

export interface Unreadable {
  readonly batch: DescribeBatch;
  readonly entry: RunEntry;
}

interface DescribeBatchState {
  readonly run: DescribeRun;
  readonly cursor: number;
  readonly described: readonly string[];
  readonly failed: readonly {
    readonly module: string;
    readonly reason: string;
  }[];
  readonly recorded: readonly RunEntry[];
}

export class DescribeBatch {
  static readonly UNREADABLE = "source could not be read";

  private constructor(
    private readonly selected: readonly DescribeSubject[],
    private readonly concurrentRuns: number,
    private readonly describer: DescriberRef,
    private readonly state: DescribeBatchState,
  ) {}

  static of(
    selected: readonly DescribeSubject[],
    concurrentRuns: number,
    describer: DescriberRef,
  ): DescribeBatch {
    return new DescribeBatch(selected, concurrentRuns, describer, {
      run: new DescribeRun(concurrentRuns),
      cursor: 0,
      described: [],
      failed: [],
      recorded: [],
    });
  }

  get total(): number {
    return this.selected.length;
  }

  lanes(): number {
    return Math.max(1, Math.min(this.concurrentRuns, this.selected.length));
  }

  next(): DescribeTurn | null {
    const { run, cursor } = this.state;
    const subject = this.selected[cursor];

    if (run.stopped !== null || subject === undefined) {
      return null;
    }

    return {
      batch: this.with({ cursor: cursor + 1 }),
      index: cursor,
      subject,
    };
  }

  entries(): RunEntry[] {
    return [...this.state.recorded];
  }

  unreadable(subject: DescribeSubject): Unreadable {
    const entry = TimedEntry.of(subject.id, {
      command: [],
      status: null,
      stderr: "",
      duration_ms: 0,
      reason: DescribeBatch.UNREADABLE,
    }).entry();

    return {
      batch: this.with({
        failed: [
          ...this.state.failed,
          { module: subject.id, reason: DescribeBatch.UNREADABLE },
        ],
        recorded: [...this.state.recorded, entry],
      }),
      entry,
    };
  }

  settle(
    subject: DescribeSubject,
    command: string[],
    durationMs: number,
    result: CallResult,
  ): Settled {
    const { run } = this.state;
    const reason = this.reasonOf(result, command[0] as string);

    if (run.stopped !== null && reason !== null) {
      return { batch: this, settlement: { kind: "ignored" } };
    }

    const entry = TimedEntry.of(subject.id, {
      command,
      status: result.started ? result.status : null,
      stderr: result.stderr,
      duration_ms: durationMs,
      ...(reason === null ? {} : { reason }),
    }).entry();
    const recorded = [...this.state.recorded, entry];

    if (reason === null) {
      return {
        batch: this.with({
          run: run.succeeded(),
          described: [...this.state.described, subject.id],
          recorded,
        }),
        settlement: {
          kind: "described",
          entry,
          responsibility: {
            line: result.stdout.trim(),
            sourceHash: subject.hash as string,
            describer: this.describer.command,
            version: this.describer.version,
          },
        },
      };
    }

    const limit = result.started && result.status === LIMIT_STATUS;
    const failedRun = run.failed(subject.id, reason, limit);

    return {
      batch: this.with({
        run: failedRun,
        failed: [...this.state.failed, { module: subject.id, reason }],
        recorded,
      }),
      settlement: {
        kind: "failed",
        reason,
        entry,
        stopsRun: failedRun.stopped !== null,
      },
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
    const described = [...this.state.described].sort();
    const failed = [...this.state.failed].sort((left, right) =>
      left.module < right.module ? -1 : left.module > right.module ? 1 : 0,
    );

    return {
      described,
      failed,
      current,
      pruned,
      stopped: this.state.run.close(
        described,
        this.selected.map((subject) => subject.id),
        failed.map((one) => one.module),
      ),
    };
  }

  private with(state: Partial<DescribeBatchState>): DescribeBatch {
    return new DescribeBatch(
      this.selected,
      this.concurrentRuns,
      this.describer,
      { ...this.state, ...state },
    );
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
