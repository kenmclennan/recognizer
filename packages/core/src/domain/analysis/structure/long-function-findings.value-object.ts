import { LONG_FUNCTION, measuredLength } from "../../function-length.js";
import type { Member } from "../../member.js";
import type { Repository } from "../../repository.js";
import type { LanguageBehaviour } from "../language-behaviour.value-object.js";
import { PolicyCheck } from "../policy-check.value-object.js";
import type { PolicyRule } from "../policy-rule.value-object.js";
import { Warning } from "../warning.entity.js";

interface MeasuredFunction {
  readonly qualified: string;
  readonly line?: number;
  readonly endLine?: number;
  readonly bodyLine?: number;
}

export class LongFunctionFindings {
  constructor(
    private readonly repository: Repository,
    private readonly policy: readonly PolicyRule[] | null,
    private readonly behaviour: LanguageBehaviour,
  ) {}

  lengths(): Record<string, number> {
    const lengths: Record<string, number> = {};

    for (const file of this.measuredFiles()) {
      for (const fn of this.functionsOf(file.members)) {
        const length = measuredLength(fn.line, fn.bodyLine, fn.endLine);

        if (length === null) {
          continue;
        }

        const key = `${file.path}::${fn.qualified}`;

        lengths[key] = Math.max(lengths[key] ?? 0, length);
      }
    }

    return lengths;
  }

  warnings(limit: number = LONG_FUNCTION): Warning[] {
    const findings: Warning[] = [];

    for (const module of this.measuredFiles()) {
      const functions = this.functionsOf(module.members);
      const counts = new Map<string, number>();

      for (const fn of functions) {
        counts.set(fn.qualified, (counts.get(fn.qualified) ?? 0) + 1);
      }

      for (const fn of functions) {
        const length = measuredLength(fn.line, fn.bodyLine, fn.endLine);

        if (
          length === null ||
          length <= limit ||
          fn.line === undefined ||
          fn.endLine === undefined
        ) {
          continue;
        }

        const identity =
          (counts.get(fn.qualified) ?? 0) > 1
            ? `${module.path}::${fn.qualified}@${fn.line}`
            : `${module.path}::${fn.qualified}`;

        findings.push(
          new Warning({
            id: `long_function:${identity}`,
            kind: "long_function",
            principle: "small-functions",
            summary:
              fn.bodyLine === undefined
                ? `${fn.qualified} is ${length} lines, over the limit of ${limit}`
                : `${fn.qualified} has a ${length}-line body, over the limit of ${limit}`,
            files: [module.path],
            members: [
              {
                file: module.path,
                name: fn.qualified,
                sourceFile: module.path,
                lines: [fn.line, fn.endLine],
              },
            ],
            measures: {
              lines: length,
              limit,
              ...(fn.bodyLine === undefined ? {} : { body_line: fn.bodyLine }),
              ...(limit === LONG_FUNCTION ? {} : { published: LONG_FUNCTION }),
            },
          }),
        );
      }
    }

    return findings.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }

  private measuredFiles() {
    const { ids } = new PolicyCheck(this.repository, this.policy).keptGraph();

    return this.repository.files.filter(
      (file) => ids.has(file.path) && !this.behaviour.isTestFile(file.path),
    );
  }

  private functionsOf(members: readonly Member[]): MeasuredFunction[] {
    const functions: MeasuredFunction[] = [];

    for (const member of members) {
      if (member.kind === "function") {
        functions.push({
          qualified: member.name,
          line: member.line,
          endLine: member.endLine,
          bodyLine: member.bodyLine,
        });

        continue;
      }

      for (const method of member.methods ?? []) {
        functions.push({
          qualified: `${member.name}.${method.name}`,
          line: method.line,
          endLine: method.endLine,
          bodyLine: method.bodyLine,
        });
      }
    }

    return functions;
  }
}
