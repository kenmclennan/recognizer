import type { SpanRule } from "./grammar-rule.value-object.js";
import { Subtree } from "./subtree.value-object.js";
import type { SyntaxNode } from "./syntax.port.js";
import type { Vocabulary } from "./vocabulary.value-object.js";

export class SpanVocabulary {
  readonly scopeCalls: ReadonlySet<string>;
  readonly statements: string;
  readonly call: string;
  readonly calleeName: string;
  readonly navigation: string;
  readonly navigationSuffix: string;
  readonly callSuffix: string;
  readonly lambdaArgument: string;
  readonly lambda: string;
  readonly jump: string;
  readonly jumpReturns: readonly string[];
  readonly label: string;
  readonly functionBody: string;
  readonly objectLiteral: string;
  readonly objectBody: string;

  constructor(
    span: SpanRule,
    private readonly vocabulary: Vocabulary,
  ) {
    this.scopeCalls = new Set(span.scope_calls);
    this.statements = span.statements_type;
    this.call = span.call_type;
    this.calleeName = span.callee_name_type;
    this.navigation = span.navigation_type;
    this.navigationSuffix = span.navigation_suffix_type;
    this.callSuffix = span.call_suffix_type;
    this.lambdaArgument = span.lambda_argument_type;
    this.lambda = span.lambda_type;
    this.jump = span.jump_type;
    this.jumpReturns = span.jump_returns;
    this.label = span.label_type;
    this.functionBody = span.function_body_type;
    this.objectLiteral = span.object_literal_type;
    this.objectBody = span.object_body_type;
  }

  comparedNode(body: SyntaxNode): SyntaxNode {
    return this.unwrap(this.expressionInterior(body) ?? body);
  }

  private statementsIn(container: SyntaxNode): SyntaxNode[] {
    const named = new Subtree(container).namedChildren();
    const block = named.find((child) => child.type === this.statements);

    return (
      block === undefined ? named : new Subtree(block).namedChildren()
    ).filter((child) => !this.vocabulary.isComment(child.type));
  }

  private calleeNameOf(call: SyntaxNode): string | null {
    const callee = call.firstChild;

    if (callee === null) {
      return null;
    }

    if (callee.type === this.calleeName) {
      return callee.text;
    }

    if (callee.type === this.navigation) {
      const suffix = new Subtree(callee).namedChildren().at(-1);

      return suffix?.type === this.navigationSuffix
        ? (new Subtree(suffix).namedChildren().at(-1)?.text ?? null)
        : null;
    }

    return null;
  }

  private lambdaStatements(call: SyntaxNode): SyntaxNode | null {
    const suffix = new Subtree(call)
      .children()
      .find((child) => child.type === this.callSuffix);
    const lambda = suffix
      ? new Subtree(suffix)
          .children()
          .find((child) => child.type === this.lambdaArgument)
      : undefined;
    const literal = lambda
      ? new Subtree(lambda)
          .children()
          .find((child) => child.type === this.lambda)
      : undefined;

    if (literal === undefined) {
      return null;
    }

    const block = new Subtree(literal)
      .children()
      .find((child) => child.type === this.statements);

    return block !== undefined && this.statementsIn(literal).length > 0
      ? block
      : null;
  }

  private soleCall(statements: SyntaxNode[]): SyntaxNode | null {
    const only = statements.length === 1 ? (statements[0] as SyntaxNode) : null;

    if (only === null) {
      return null;
    }

    if (only.type === this.call) {
      return only;
    }

    if (only.type !== this.jump) {
      return null;
    }

    const first = only.firstChild?.type ?? "";

    if (!this.jumpReturns.includes(first)) {
      return null;
    }

    const operands = new Subtree(only)
      .namedChildren()
      .filter(
        (child) =>
          child.type !== this.label && !this.vocabulary.isComment(child.type),
      );
    const operand = operands.length === 1 ? (operands[0] as SyntaxNode) : null;

    return operand?.type === this.call ? operand : null;
  }

  private unwrap(container: SyntaxNode): SyntaxNode {
    let current = container;

    for (;;) {
      const call = this.soleCall(this.statementsIn(current));
      const name = call === null ? null : this.calleeNameOf(call);
      const inner =
        call !== null && name !== null && this.scopeCalls.has(name)
          ? this.lambdaStatements(call)
          : null;

      if (inner === null) {
        return current;
      }

      current = inner;
    }
  }

  private expressionInterior(body: SyntaxNode): SyntaxNode | null {
    if (body.type !== this.functionBody) {
      return null;
    }

    const expression = new Subtree(body)
      .namedChildren()
      .filter((child) => !this.vocabulary.isComment(child.type))
      .at(-1);

    if (expression?.type === this.objectLiteral) {
      return (
        new Subtree(expression)
          .children()
          .find((child) => child.type === this.objectBody) ?? null
      );
    }

    if (expression?.type === this.lambda) {
      return (
        new Subtree(expression)
          .children()
          .find((child) => child.type === this.statements) ?? null
      );
    }

    return null;
  }
}
