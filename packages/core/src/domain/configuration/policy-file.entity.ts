import type { RepositoryText } from "../repository-text.js";
import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import { KeyedFile } from "./keyed-file.entity.js";
import type { PolicyRepository } from "./policy.repository.js";

export class PolicyFile extends KeyedFile {
  static stored(root: RepositoryRoot, stored: RepositoryText): PolicyFile {
    return new PolicyFile(root, stored.present, stored.text, stored.hash);
  }

  withText(text: string): PolicyFile {
    return new PolicyFile(this.root, true, text, null);
  }

  introducedProblems(
    edited: PolicyFile,
    policy: Pick<PolicyRepository, "problems">,
  ): string | null {
    const before = new Set(policy.problems(this));
    const added = policy
      .problems(edited)
      .filter((message) => !before.has(message));

    return added.length === 0 ? null : added.join("; ");
  }
}
