import {
  type PolicyRule,
  PolicyRules,
} from "../../../domain/analysis/policy-rule.value-object.js";
import { PolicyDocument } from "../../../domain/configuration/policy-document.entity.js";
import { RetiredKeys } from "../../../domain/configuration/retired-keys.specification.js";
import { PolicyProblems } from "../../../domain/plugins/policy-problems.value-object.js";
import type { RepositoryChecks } from "../../../domain/plugins/repository-checks.port.js";
import { RepositoryTarget } from "../../../domain/plugins/repository-target.value-object.js";
import {
  type Found,
  ProblemFix,
  type SetupFix,
} from "../../../domain/plugins/setup-problem.value-object.js";
import { ShellWord } from "../../../domain/plugins/shell-word.value-object.js";
import { CachedScans } from "../../../domain/scanning/cached-scans.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export class PolicyAreaService {
  constructor(private readonly repository: RepositoryChecks) {}

  read(
    root: RepositoryRoot,
    named: boolean,
    languages: readonly string[],
  ): Found[] {
    const target = new RepositoryTarget(root.value, named);
    const file = this.repository.policyDisplayName;
    const facts = this.repository.policyFacts(root);

    if (facts.kind === "absent") {
      return [];
    }

    const retired = RetiredKeys.standard().policyKeysIn(facts.keys);
    const found: Found[] = [];

    if (retired.length > 0) {
      found.push({
        code: "policy-retired",
        subject: file,
        line: `the policy uses retired keys: ${retired.join(", ")}`,
        fix: new ProblemFix(this.policyCommand(target, "--migrate"), true),
      });
    }

    if (!facts.parsed.ok) {
      return [
        ...found,
        ...facts.parsed.messages
          .filter((line) => !PolicyDocument.isRetiredPolicyKeyMessage(line))
          .map((line) => ({
            code: "policy-invalid" as const,
            subject: file,
            line,
            fix: this.invalidFix(file),
          })),
      ];
    }

    const policy = facts.parsed.rules;
    const rules = new PolicyRules(policy);

    if (
      (rules.entries().length === 0 && rules.forbids().length === 0) ||
      languages.length === 0
    ) {
      return [];
    }

    const state = CachedScans.read(root, languages, this.repository).stateAt(
      root,
      this.repository,
      this.repository,
    );
    const where = languages.join(", ");
    const scan = `recognizer scan${named ? ` ${new ShellWord(root.value).quoted()}` : ""}`;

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
              fix: this.entryFix(target, problem.subject),
            }
          : {
              code: "policy-forbid" as const,
              subject: problem.subject,
              line: problem.text,
              fix: new ProblemFix(
                `correct the glob ${problem.subject} in ${file}, or remove it from its forbid rule`,
              ),
            },
      );
  }

  private policyCommand(target: RepositoryTarget, arguments_: string): string {
    return target.command(`recognizer policy ${arguments_}`);
  }

  private entryFix(target: RepositoryTarget, glob: string): SetupFix {
    return new ProblemFix(
      this.policyCommand(
        target,
        `--unset entry ${new ShellWord(glob).quoted()}`,
      ),
      true,
    );
  }

  private invalidFix(file: string): SetupFix {
    return new ProblemFix(
      `recognizer policy cannot repair a structurally invalid policy: correct ${file} by hand, then run recognizer policy --list to confirm it reads`,
    );
  }
}
