import { InvalidRequest } from "../invalid-request.js";
import type { Gap } from "../sensing/gap.value-object.js";
import { REFUSED_RUN_EXIT, STOPPED_RUN_EXIT } from "./scan-run.entity.js";

export type ScanOutcome =
  | { status: "finished" }
  | { status: "failed"; reason: "phases" }
  | { status: "failed"; reason: "invalid-request"; messages: string[] }
  | { status: "failed"; reason: "crashed"; error: unknown }
  | { status: "refused"; reason: "lock" }
  | { status: "refused"; reason: "preflight"; gaps: Gap[] }
  | { status: "stopped" };

export type ScanExit =
  | { code: number }
  | { invalid: string[] }
  | { crashed: unknown };

export const LOCK_REFUSED_EXIT = 3;

export class ScanOutcomes {
  private constructor(readonly outcome: ScanOutcome) {}

  static of(outcome: ScanOutcome): ScanOutcomes {
    return new ScanOutcomes(outcome);
  }

  static ofError(error: unknown): ScanOutcomes {
    return new ScanOutcomes(
      error instanceof InvalidRequest
        ? {
            status: "failed",
            reason: "invalid-request",
            messages: error.messages,
          }
        : { status: "failed", reason: "crashed", error },
    );
  }

  exit(): ScanExit {
    const { outcome } = this;

    if (outcome.status === "finished") {
      return { code: 0 };
    }

    if (outcome.status === "refused") {
      return {
        code: outcome.reason === "lock" ? LOCK_REFUSED_EXIT : REFUSED_RUN_EXIT,
      };
    }

    if (outcome.status === "stopped") {
      return { code: STOPPED_RUN_EXIT };
    }

    if (outcome.reason === "phases") {
      return { code: 1 };
    }

    if (outcome.reason === "invalid-request") {
      return { invalid: outcome.messages };
    }

    return { crashed: outcome.error ?? new Error("scan crashed") };
  }
}
