import { findFunctions } from "../duplication/functions.js";
import type { Grammar, GrammarRule } from "../duplication/grammars.js";
import { assignIdentities } from "../duplication/identity.js";
import type { SyntaxParser } from "../duplication/syntax.js";
import { FunctionBody } from "./function-body.value-object.js";
import { MeasuredFunction } from "./measured-function.value-object.js";

export class ModuleSource {
  constructor(
    readonly module: string,
    private readonly text: string,
    private readonly rule: GrammarRule,
  ) {}

  functions(parsers: ReadonlyMap<Grammar, SyntaxParser>): MeasuredFunction[] {
    const parser = parsers.get(this.rule.name);

    if (parser === undefined) {
      throw new Error(
        `no ${this.rule.name} parser is loaded for ${this.module}`,
      );
    }

    const tree = parser.parse(this.text);

    if (tree === null) {
      return [];
    }

    try {
      const found = findFunctions(tree.rootNode, this.rule).filter(
        (one) => !one.node.hasError,
      );
      const ids = new Set(found.map((one) => one.node.id));
      const identities = assignIdentities(
        found.map(
          (one) =>
            [
              this.module,
              one.qualified,
              one.node.startPosition.row + 1,
            ] as const,
        ),
      );

      return found.map((one, index) => {
        const excluded = new Set(ids);

        excluded.delete(one.node.id);

        return new MeasuredFunction(
          identities[index] as string,
          one.qualified,
          one.node.startPosition.row + 1,
          one.node.endPosition.row + 1,
          new FunctionBody(
            one.node,
            this.rule,
            excluded,
          ).cyclomaticComplexity(),
        );
      });
    } finally {
      tree.delete();
    }
  }
}
