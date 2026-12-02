import type { PolicyRepository } from "../policy-repository.js";

export class PolicyEdit {
  private constructor(
    private readonly original: string,
    private readonly edited: string,
  ) {}

  static of(original: string, edited: string): PolicyEdit {
    return new PolicyEdit(original, edited);
  }

  introducedProblems(
    policy: Pick<PolicyRepository, "problems">,
  ): string | null {
    const before = new Set(policy.problems(this.original));
    const added = policy
      .problems(this.edited)
      .filter((message) => !before.has(message));

    return added.length === 0 ? null : added.join("; ");
  }
}
