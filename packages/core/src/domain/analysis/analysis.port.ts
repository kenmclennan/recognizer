import type { Repository } from "../repository.js";
import type { Say } from "../shared/process.port.js";
import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import type { PolicyRule } from "./policy-rule.value-object.js";

export interface Analysis {
  readonly name: string;
  reportPolicyProblems(
    root: RepositoryRoot,
    repository: Repository,
    rules: readonly PolicyRule[] | null,
    say: Say,
    file?: string,
  ): void;
}
