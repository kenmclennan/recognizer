import {
  type PolicyProblem,
  PolicyProblems,
  type PolicyRule,
  type Repository,
} from "@recognizer/core";

export { type PolicyProblem, PolicyProblems };

export function warnPolicyProblems(
  stderr: (text: string) => void,
  policyFile: string,
  repository: Repository,
  policy: readonly PolicyRule[] | null,
): void {
  for (const problem of new PolicyProblems(repository, policy).found()) {
    stderr(`warning: ${policyFile}: ${problem.text}\n`);
  }
}
