import type { RunFailure } from "../run-record.js";
import type { RunView } from "./run.js";

export interface EarlierFailure {
  runId: string;
  failure: RunFailure | null;
  exit: number | null;
}

function active(run: RunView): boolean {
  return run.state === "checking" || run.state === "running";
}

export function earlierFailureOf(
  held: EarlierFailure | null,
  before: RunView | null,
  after: RunView | null,
): EarlierFailure | null {
  if (after === null || !active(after)) {
    return null;
  }

  if (before !== null && before.id !== after.id) {
    return before.state === "failed"
      ? { runId: before.id, failure: before.failure, exit: before.exit }
      : null;
  }

  return held;
}
