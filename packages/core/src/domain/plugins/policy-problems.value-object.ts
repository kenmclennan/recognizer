import {
  type PolicyRule,
  PolicyRules,
} from "../analysis/policy-rule.value-object.js";
import { compileGlob } from "../glob.js";
import type { Repository } from "../repository.js";

export interface PolicyProblem {
  readonly kind: "entry" | "forbid";
  readonly subject: string;
  readonly text: string;
}

export class PolicyProblems {
  private static readonly FOREIGN_PREFIX = "foreign:";

  constructor(
    private readonly repository: Repository,
    private readonly policy: readonly PolicyRule[] | null,
  ) {}

  found(): PolicyProblem[] {
    const rules = new PolicyRules(this.policy);
    const entryRules = rules.entries();
    const forbidRules = rules.forbids();

    if (entryRules.length === 0 && forbidRules.length === 0) {
      return [];
    }

    const scanned = new Set<string>();

    for (const file of this.repository.files) {
      scanned.add(file.path);
    }

    const matchesNothing = (glob: string): boolean => {
      const matches = compileGlob(glob);

      return ![...scanned].some((id) => matches(id));
    };

    const entries = [...new Set(entryRules.map((rule) => rule.glob))]
      .filter(matchesNothing)
      .map((glob) => ({
        kind: "entry" as const,
        subject: glob,
        text: `policy entry ${glob} matches no scanned file`,
      }));

    const forbids = new Map<string, PolicyProblem>();

    for (const rule of forbidRules) {
      for (const glob of [...rule.from, ...rule.to]) {
        const text = `policy forbid ${rule.pattern}: ${glob} matches no scanned file`;

        if (
          !glob.startsWith(PolicyProblems.FOREIGN_PREFIX) &&
          matchesNothing(glob) &&
          !forbids.has(text)
        ) {
          forbids.set(text, { kind: "forbid", subject: glob, text });
        }
      }
    }

    return [
      ...entries.sort((a, b) => PolicyProblems.compare(a.subject, b.subject)),
      ...[...forbids.values()].sort(
        (a, b) =>
          PolicyProblems.compare(a.subject, b.subject) ||
          PolicyProblems.compare(a.text, b.text),
      ),
    ];
  }

  private static compare(a: string, b: string): number {
    return a < b ? -1 : a > b ? 1 : 0;
  }
}
