import {
  type PolicyRule,
  PolicyRules,
} from "../analysis/policy-rule.value-object.js";
import { compileGlob } from "../glob.js";
import type { Repository } from "../repository.js";
import { OrderedText } from "./ordered-text.value-object.js";
import type { SurveyPolicy } from "./setup-survey.value-object.js";
import { TopFolder } from "./top-folder.value-object.js";

export class PolicyCoverage {
  private constructor(
    private readonly policy: readonly PolicyRule[] | null,
    private readonly repository: Repository | null,
  ) {}

  static of(
    policy: readonly PolicyRule[] | null,
    repository: Repository | null,
  ): PolicyCoverage {
    return new PolicyCoverage(policy, repository);
  }

  survey(present: boolean): SurveyPolicy {
    return { present, uncovered: this.uncovered() };
  }

  uncovered(): string[] {
    const { policy, repository } = this;

    if (policy === null || repository === null) {
      return [];
    }

    const rules = new PolicyRules(policy);
    const matchers = [
      ...rules.ignores().map((rule) => (id: string) => rule.ignores(id)),
      ...rules.entries().map((rule) => (id: string) => rule.marks(id)),
      ...rules
        .forbids()
        .flatMap((rule) =>
          [...rule.from, ...rule.to]
            .filter((glob) => !glob.startsWith("foreign:"))
            .map(compileGlob),
        ),
    ];
    const folders = new Map<string, boolean>();

    for (const file of repository.files) {
      const folder = TopFolder.of(file.path).name();
      const covered = matchers.some((matches) => matches(file.path));

      folders.set(folder, (folders.get(folder) ?? false) || covered);
    }

    return [...folders]
      .filter(([, covered]) => !covered)
      .map(([folder]) => folder)
      .sort((a, b) => OrderedText.of(a).compareTo(b));
  }
}
