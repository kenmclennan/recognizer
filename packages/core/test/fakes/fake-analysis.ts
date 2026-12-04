import type {
  Analysis,
  PolicyRule,
  Repository,
  RepositoryRoot,
  Say,
} from "../../src/index.js";

export class FakeAnalysis implements Analysis {
  readonly name = "analysis";
  readonly problems: string[] = [];

  reportPolicyProblems(
    _root: RepositoryRoot,
    _repository: Repository,
    _rules: readonly PolicyRule[] | null,
    _say: Say,
    file?: string,
  ): void {
    this.problems.push(file ?? "");
  }
}
