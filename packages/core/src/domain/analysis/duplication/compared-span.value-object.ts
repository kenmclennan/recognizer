import type { GrammarRule } from "./grammar-rule.value-object.js";
import { SpanVocabulary } from "./span-vocabulary.value-object.js";
import { Subtree } from "./subtree.value-object.js";
import type { SyntaxNode } from "./syntax.port.js";
import { Vocabulary } from "./vocabulary.value-object.js";

export class ComparedSpan {
  constructor(
    readonly node: SyntaxNode,
    readonly lines: number,
  ) {}

  static of(fn: SyntaxNode, rule: GrammarRule): ComparedSpan | null {
    const vocabulary = Vocabulary.of(rule);
    const body = vocabulary.bodyOf(fn);

    if (body === null) {
      return null;
    }

    if (rule.span === null) {
      return new ComparedSpan(body, new Subtree(fn).lines());
    }

    const node = new SpanVocabulary(rule.span, vocabulary).comparedNode(body);

    return new ComparedSpan(node, new Subtree(node).lines());
  }
}
