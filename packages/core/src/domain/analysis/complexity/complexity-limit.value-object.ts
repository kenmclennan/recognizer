import { COMPLEXITY_LIMIT } from "../../function-length.js";
import type { StructureSettings } from "../../structure-settings.js";
import { Warning } from "../warning.entity.js";
import type { MeasuredFunction } from "./measured-function.value-object.js";

export class ComplexityLimit {
  private readonly limit: number;

  constructor(settings: Pick<StructureSettings, "complexity_limit">) {
    this.limit = settings.complexity_limit;
  }

  isExceededBy(fn: MeasuredFunction): boolean {
    return fn.complexity > this.limit;
  }

  warningFor(module: string, fn: MeasuredFunction): Warning {
    return new Warning({
      id: `complexity:${fn.identity}`,
      kind: "complexity",
      principle: "cyclomatic-complexity-limit",
      summary: `${fn.qualified} has complexity ${fn.complexity}, over the limit of ${this.limit}`,
      files: [module],
      members: [
        {
          file: module,
          name: fn.qualified,
          sourceFile: module,
          lines: [fn.startLine, fn.endLine],
        },
      ],
      measures: {
        complexity: fn.complexity,
        limit: this.limit,
        ...(this.limit === COMPLEXITY_LIMIT
          ? {}
          : { published: COMPLEXITY_LIMIT }),
      },
    });
  }
}
