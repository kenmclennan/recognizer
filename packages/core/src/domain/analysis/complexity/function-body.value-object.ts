import type { GrammarRule } from "../duplication/grammar-rule.value-object.js";
import { Subtree } from "../duplication/subtree.value-object.js";
import type { SyntaxNode } from "../duplication/syntax.port.js";
import { Vocabulary } from "../duplication/vocabulary.value-object.js";

export class FunctionBody {
  constructor(
    private readonly node: SyntaxNode,
    private readonly rule: GrammarRule,
    private readonly excluded: ReadonlySet<number>,
  ) {}

  cyclomaticComplexity(): number {
    let total = 1;
    const stack = new Subtree(this.node).children();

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

      stack.push(...new Subtree(current).children());
    }

    return total;
  }

  private addsOne(node: SyntaxNode): boolean {
    if (this.rule.branch_types.includes(node.type)) {
      return true;
    }

    const vocabulary = Vocabulary.of(this.rule);

    if (!vocabulary.operatorNodeTypes.has(node.type)) {
      return false;
    }

    const operator = vocabulary.child(node, vocabulary.fields.operator);

    return (
      operator !== null && this.rule.boolean_operators.includes(operator.type)
    );
  }
}
