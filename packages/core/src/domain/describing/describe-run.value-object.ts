import type { DescribeStop } from "../run/scan-event.event.js";

export const LIMIT_STATUS = 75;

export class DescribeRun {
  readonly threshold: number;

  constructor(
    concurrentRuns: number,
    private readonly failuresInARow = 0,
    readonly stopped: DescribeStop | null = null,
  ) {
    this.threshold = Math.max(concurrentRuns, 2);
  }

  succeeded(): DescribeRun {
    return new DescribeRun(this.threshold, 0, this.stopped);
  }

  failed(module: string, reason: string, limit: boolean): DescribeRun {
    const failures = this.failuresInARow + 1;

    if (!limit && failures < this.threshold) {
      return new DescribeRun(this.threshold, failures, this.stopped);
    }

    return new DescribeRun(this.threshold, failures, {
      cause: limit ? "limit" : "failures",
      module,
      reason,
      described: 0,
      not_described: [],
      threshold: this.threshold,
    });
  }

  close(
    described: readonly string[],
    selected: readonly string[],
    failed: readonly string[],
  ): DescribeStop | null {
    const stop = this.stopped;

    if (stop === null) {
      return null;
    }

    const failedIds = new Set(failed);

    return {
      ...stop,
      described: described.length,
      not_described: selected
        .filter((id) => !described.includes(id) && !failedIds.has(id))
        .sort(),
    };
  }
}
