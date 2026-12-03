import type { EntryRule, LanguageBehaviour } from "@recognizer/core";
import { compileGlob } from "@recognizer/core";

export class EntryPointSpecification {
  constructor(
    private readonly policyEntry: readonly EntryRule[],
    private readonly entryGlobs: readonly string[],
    private readonly behaviour: LanguageBehaviour,
  ) {}

  isSatisfiedBy(id: string, scanned: boolean): boolean {
    if (
      scanned ||
      this.policyEntry.some((rule) => rule.marks(id)) ||
      this.behaviour.isTestFile(id)
    ) {
      return true;
    }

    return this.entryGlobs.some((glob) => compileGlob(glob)(id));
  }
}
