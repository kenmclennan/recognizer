import { Baseline } from "./baseline.entity.js";
import type { BaselineEntry } from "./baseline-entry.value-object.js";
import { Candidate, type ReportedViolation } from "./candidate.value-object.js";
import { Ranking } from "./ranking.value-object.js";

export class Ranked {
  readonly violations: ReportedViolation[];
  readonly new: ReportedViolation[];
  readonly fixed: BaselineEntry[];

  constructor(fields: {
    readonly violations: ReportedViolation[];
    readonly new: ReportedViolation[];
    readonly fixed: BaselineEntry[];
  }) {
    this.violations = fields.violations;
    this.new = fields.new;
    this.fixed = fields.fixed;
  }

  static of(
    candidates: readonly Candidate[],
    baseline: readonly BaselineEntry[] | null,
  ): Ranked {
    const ranking = Ranking.of(candidates, baseline);

    return new Ranked({
      violations: candidates.map((one) => one.value),
      new: ranking.fresh.map(({ candidate, fresh, grown }) =>
        candidate.reportedAmong(fresh, grown),
      ),
      fixed: [...ranking.fixed],
    });
  }

  private static touches(
    named: ReadonlySet<string>,
    names: readonly string[],
  ): boolean {
    return names.some((name) => named.has(name));
  }

  withoutFixedKeys(hidden: ReadonlySet<string>): Ranked {
    return new Ranked({
      violations: this.violations,
      new: this.new,
      fixed: this.fixed.filter((entry) => !hidden.has(Baseline.keyOf(entry))),
    });
  }

  narrowedTo(named: ReadonlySet<string>): Ranked {
    return new Ranked({
      violations: this.violations.filter((one) =>
        Ranked.touches(named, Candidate.modulesOf(one)),
      ),
      new: this.new.filter((one) =>
        Ranked.touches(named, Candidate.modulesOf(one)),
      ),
      fixed: this.fixed.filter((one) =>
        Ranked.touches(named, Baseline.modulesOf(one)),
      ),
    });
  }

  shrinks(): boolean {
    return this.new.length === 0 && this.fixed.length > 0;
  }
}
