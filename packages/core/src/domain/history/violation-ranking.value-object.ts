import type { Violation } from "../analysis/violation.entity.js";
import { Baseline } from "./baseline.entity.js";
import type { BaselineEntry } from "./baseline-entry.value-object.js";
import { Ranking } from "./ranking.value-object.js";

export type ReportedNew = Violation & { readonly grown?: true };

export class ViolationRanking {
  readonly violations: Violation[];
  readonly new: ReportedNew[];
  readonly fixed: BaselineEntry[];

  private constructor(
    violations: Violation[],
    reported: ReportedNew[],
    fixed: BaselineEntry[],
  ) {
    this.violations = violations;
    this.new = reported;
    this.fixed = fixed;
  }

  static against(
    violations: Violation[],
    baseline: readonly BaselineEntry[] | null,
  ): ViolationRanking {
    const ranking = Ranking.of(
      violations.map((violation) => ({
        violation,
        keys: Baseline.keysOf(violation),
      })),
      baseline,
    );

    return new ViolationRanking(
      violations,
      ranking.fresh.map(({ candidate, fresh, grown }) => {
        const keys = candidate.keys;
        const narrowed: ReportedNew = candidate.violation.narrowedTo(
          (_, index) => fresh.has(keys[index] as string),
        );

        return grown
          ? Object.assign(narrowed, { grown: true as const })
          : narrowed;
      }),
      [...ranking.fixed],
    );
  }
}
