import { violationKeys } from "../../domain/history/baseline.js";
import type {
  BaselineEntry,
  Identity,
} from "../../domain/history/baseline-repository.js";
import { rankByKeys } from "../../domain/history/rank-by-keys.js";
import type { Violation } from "../../domain/violation.js";

export type ReportedNew = Violation & { grown?: true };

export interface CheckResult {
  violations: Violation[];
  new: ReportedNew[];
  fixed: BaselineEntry[];
}

export function rankAgainstBaseline(
  violations: Violation[],
  baseline: Identity[] | BaselineEntry[] | null,
): CheckResult {
  const ranking = rankByKeys(
    violations.map((violation) => ({
      violation,
      keys: violationKeys(violation),
    })),
    baseline,
  );

  return {
    violations,
    new: ranking.new.map(({ candidate, fresh, grown }) => {
      const keys = candidate.keys;
      const narrowed: ReportedNew = candidate.violation.narrowedTo((_, index) =>
        fresh.has(keys[index] as string),
      );

      return grown
        ? Object.assign(narrowed, { grown: true as const })
        : narrowed;
    }),
    fixed: ranking.fixed,
  };
}
