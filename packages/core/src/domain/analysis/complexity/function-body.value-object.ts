import type { GrammarRule } from "../duplication/grammars.js";
import {
  childrenOf,
  fieldChild,
  type SyntaxNode,
} from "../duplication/syntax.js";
import { vocabularyOf } from "../duplication/vocabulary.js";

export class FunctionBody {
  constructor(
    private readonly node: SyntaxNode,
    private readonly rule: GrammarRule,
    private readonly excluded: ReadonlySet<number>,
  ) {}

  cyclomaticComplexity(): number {
    let total = 1;
    const stack = childrenOf(this.node);

    for (
      let current = stack.pop();
      current !== undefined;
      current = stack.pop()
    ) {
      if (this.excluded.has(current.id)) {
        continue;
      }

      if (this.addsOne(current)) {
        total += 1;
      }

      stack.push(...childrenOf(current));
    }

    return total;
  }

  private addsOne(node: SyntaxNode): boolean {
    if (this.rule.branch_types.includes(node.type)) {
      return true;
    }

    const vocabulary = vocabularyOf(this.rule);

    if (!vocabulary.operatorNodeTypes.has(node.type)) {
      return false;
    }

    const operator = fieldChild(node, vocabulary.fields.operator);

    return (
      operator !== null && this.rule.boolean_operators.includes(operator.type)
    );
  }
}
