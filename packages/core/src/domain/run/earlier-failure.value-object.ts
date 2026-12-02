import type { RunFailure } from "../shared/run-entry.value-object.js";
import type { RunView } from "./run.entity.js";

export interface EarlierFailure {
  readonly runId: string;
  readonly failure: RunFailure | null;
  readonly exit: number | null;
}

export class EarlierFailures {
  private constructor(private readonly held: EarlierFailure | null) {}

  static of(held: EarlierFailure | null): EarlierFailures {
    return new EarlierFailures(held);
  }

  private active(run: RunView): boolean {
    return run.state === "checking" || run.state === "running";
  }

  after(before: RunView | null, after: RunView | null): EarlierFailure | null {
    if (after === null || !this.active(after)) {
      return null;
    }

    if (before !== null && before.id !== after.id) {
      return before.state === "failed"
        ? { runId: before.id, failure: before.failure, exit: before.exit }
        : null;
    }

    return this.held;
  }
}
