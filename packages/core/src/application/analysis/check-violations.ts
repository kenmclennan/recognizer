import type { Identity } from "../../domain/history/baseline-entry.value-object.js";
import { ViolationRanking } from "../../domain/history/violation-ranking.value-object.js";
import type { PolicyRule } from "../../domain/policy-rule.js";
import type { Repository } from "../../domain/repository.js";

export function checkViolations(
  repository: Repository,
  rules: readonly PolicyRule[],
  baseline: Identity[] | null,
): ViolationRanking {
  return ViolationRanking.against(repository.violations(rules), baseline);
}
