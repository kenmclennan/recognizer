import {
  type PolicyRule,
  PolicyRules,
} from "../analysis/policy-rule.value-object.js";
import { PolicyDocument } from "../configuration/policy-document.entity.js";
import { RetiredKeys } from "../configuration/retired-keys.specification.js";
import type { CachedScansState } from "../scanning/cached-scans.value-object.js";
import { PolicyProblems } from "./policy-problems.value-object.js";
import type { PolicyFacts } from "./repository-checks.port.js";
import type { RepositoryTarget } from "./repository-target.value-object.js";
import {
  type Found,
  ProblemFix,
  type SetupFix,
} from "./setup-problem.value-object.js";
import { ShellWord } from "./shell-word.value-object.js";

export class PolicyDiagnosis {
  constructor(
    private readonly facts: PolicyFacts,
    private readonly file: string,
    private readonly target: RepositoryTarget,
    private readonly languages: readonly string[],
  ) {}

  comparesWithScan(): boolean {
    if (this.facts.kind === "absent" || !this.facts.parsed.ok) {
      return false;
    }

    const rules = new PolicyRules(this.facts.parsed.rules);

    return (
      (rules.entries().length > 0 || rules.forbids().length > 0) &&
      this.languages.length > 0
    );
  }

  problems(scans: CachedScansState | null): Found[] {
    if (this.facts.kind === "absent") {
      return [];
    }

    const retired = RetiredKeys.standard().policyKeysIn(this.facts.keys);
    const found: Found[] = [];

    if (retired.length > 0) {
      found.push({
        code: "policy-retired",
        subject: this.file,
        line: `the policy uses retired keys: ${retired.join(", ")}`,
        fix: new ProblemFix(this.policyCommand("--migrate"), true),
      });
    }

    if (!this.facts.parsed.ok) {
      return [
        ...found,
        ...this.facts.parsed.messages
          .filter((line) => !PolicyDocument.isRetiredPolicyKeyMessage(line))
          .map((line) => ({
            code: "policy-invalid" as const,
            subject: this.file,
            line,
            fix: this.invalidFix(),
          })),
      ];
    }

    if (scans === null || !this.comparesWithScan()) {
      return [];
    }

    return this.againstScan(scans, this.facts.parsed.rules);
  }

  private againstScan(
    state: CachedScansState,
    policy: readonly PolicyRule[],
  ): Found[] {
    const where = this.languages.join(", ");
    const scan = `recognizer scan${this.target.named ? ` ${new ShellWord(this.target.repository).quoted()}` : ""}`;

    if (state.state === "corrupt") {
      return [
        {
          code: "scan-stale",
          subject: where,
          line: `${state.cache.line()}: the policy was not compared with the code`,
          fix: new ProblemFix(`remove ${state.cache.file}, then run ${scan}`),
        },
      ];
    }

    if (state.state === "missing") {
      return [
        {
          code: "scan-missing",
          subject: where,
          line: `no scan of ${where}: the policy was not compared with the code`,
          fix: new ProblemFix(scan, true),
        },
      ];
    }

    if (state.state === "stale" && state.reason === "uncommitted") {
      const count = state.paths.length;
      const shown = state.paths.slice(0, 3).join(", ");
      const more = count > 3 ? ` and ${count - 3} more` : "";

      return [
        {
          code: "scan-stale",
          subject: where,
          line: `the scan of ${where} was not used: the working tree has ${count} uncommitted ${count === 1 ? "change" : "changes"} outside .recognizer/ (${shown}${more}), so the policy was not compared with the code`,
          fix: new ProblemFix(
            `commit, ignore or stash these changes, then run ${scan}`,
          ),
        },
      ];
    }

    if (state.state === "stale") {
      return [
        {
          code: "scan-stale",
          subject: where,
          line: `the scan of ${where} is out of date with the working tree: the policy was not compared with the code`,
          fix: new ProblemFix(scan, true),
        },
      ];
    }

    return new PolicyProblems(state.repository, policy)
      .found()
      .map((problem) =>
        problem.kind === "entry"
          ? {
              code: "policy-entry" as const,
              subject: problem.subject,
              line: problem.text,
              fix: this.entryFix(problem.subject),
            }
          : {
              code: "policy-forbid" as const,
              subject: problem.subject,
              line: problem.text,
              fix: new ProblemFix(
                `correct the glob ${problem.subject} in ${this.file}, or remove it from its forbid rule`,
              ),
            },
      );
  }

  private policyCommand(arguments_: string): string {
    return this.target.command(`recognizer policy ${arguments_}`);
  }

  private entryFix(glob: string): SetupFix {
    return new ProblemFix(
      this.policyCommand(`--unset entry ${new ShellWord(glob).quoted()}`),
      true,
    );
  }

  private invalidFix(): SetupFix {
    return new ProblemFix(
      `recognizer policy cannot repair a structurally invalid policy: correct ${this.file} by hand, then run recognizer policy --list to confirm it reads`,
    );
  }
}
