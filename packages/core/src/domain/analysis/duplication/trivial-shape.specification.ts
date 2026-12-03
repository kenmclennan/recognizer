import { Subtree } from "./subtree.value-object.js";
import type { SyntaxNode } from "./syntax.port.js";
import type { Vocabulary } from "./vocabulary.value-object.js";

export class TrivialShape {
  constructor(private readonly vocabulary: Vocabulary) {}

  isSatisfiedBy(fn: SyntaxNode): boolean {
    return this.isConstructorShape(fn) || this.isAccessorShape(fn);
  }

  private isDocstring(node: SyntaxNode): boolean {
    return (
      this.vocabulary.expressionStatementTypes.has(node.type) &&
      node.namedChildCount === 1 &&
      this.vocabulary.docstringStringTypes.has(
        new Subtree(node).namedChildren()[0]?.type as string,
      )
    );
  }

  private statementsOf(fn: SyntaxNode): SyntaxNode[] {
    const vocabulary = this.vocabulary;
    const body = vocabulary.bodyOf(fn);

    if (body === null) {
      return [];
    }

    const named = new Subtree(body).namedChildren();
    let block = named.find((c) => vocabulary.blockTypes.has(c.type)) ?? null;

    if (block === null && vocabulary.blockTypes.has(body.type)) {
      block = body;
    }

    if (block === null) {
      return named.filter((c) => !vocabulary.isComment(c.type));
    }

    return new Subtree(block)
      .namedChildren()
      .filter((c) => !vocabulary.isComment(c.type) && !this.isDocstring(c));
  }

  private parameterNames(fn: SyntaxNode): Set<string> {
    const vocabulary = this.vocabulary;
    const parameters =
      vocabulary.child(fn, vocabulary.fields.parameters) ??
      new Subtree(fn)
        .children()
        .find((c) => vocabulary.parameterListTypes.has(c.type)) ??
      null;
    const names = new Set<string>();

    for (const parameter of parameters === null
      ? []
      : new Subtree(parameters).namedChildren()) {
      let name =
        vocabulary.child(parameter, vocabulary.fields.parameter_pattern) ??
        vocabulary.child(parameter, vocabulary.fields.name);

      if (name === null && vocabulary.plainNameTypes.has(parameter.type)) {
        name = parameter;
      }

      name ??=
        new Subtree(parameter)
          .namedChildren()
          .find((c) => vocabulary.plainNameTypes.has(c.type)) ?? null;

      if (name !== null && vocabulary.plainNameTypes.has(name.type)) {
        names.add(name.text);
      }
    }

    return names;
  }

  private isAtom(node: SyntaxNode): boolean {
    return this.vocabulary.isLiteral(node.type) || this.vocabulary.isSelf(node);
  }

  private unwrapArgument(node: SyntaxNode): SyntaxNode {
    const first = new Subtree(node).namedChildren()[0];

    if (this.vocabulary.argumentWrapperTypes.has(node.type) && first) {
      return first;
    }

    return node;
  }

  private callArguments(call: SyntaxNode): SyntaxNode[] {
    const vocabulary = this.vocabulary;
    const isList = (c: SyntaxNode) => vocabulary.argumentListTypes.has(c.type);
    const named = new Subtree(call).namedChildren();
    let args = vocabulary.child(call, vocabulary.fields.arguments);

    args ??= named.find(isList) ?? null;

    if (args === null) {
      const suffix = named.find((c) => vocabulary.callSuffixTypes.has(c.type));

      args =
        suffix === undefined
          ? null
          : (new Subtree(suffix).namedChildren().find(isList) ?? null);
    }

    if (args === null) {
      return [];
    }

    return new Subtree(args)
      .namedChildren()
      .filter((c) => !vocabulary.isComment(c.type))
      .map((c) => this.unwrapArgument(c));
  }

  private subscriptAtoms(node: SyntaxNode): SyntaxNode[] {
    if (this.vocabulary.subscriptArgumentListTypes.has(node.type)) {
      return new Subtree(node)
        .namedChildren()
        .filter((c) => !this.vocabulary.isComment(c.type))
        .map((c) => this.unwrapArgument(c));
    }

    return [node];
  }

  private lookupChain(start: SyntaxNode): boolean {
    const vocabulary = this.vocabulary;
    let node = start;

    for (;;) {
      if (node.childCount === 0) {
        return (
          vocabulary.identifierLeafTypes.has(node.type) ||
          vocabulary.isSelf(node)
        );
      }

      if (vocabulary.selfTypes.has(node.type)) {
        return true;
      }

      const isMember = vocabulary.memberTypes.has(node.type);
      const isSubscript = vocabulary.subscriptTypes.has(node.type);

      if (isMember || isSubscript) {
        const [head, ...rest] = new Subtree(node).namedChildren();

        if (head === undefined) {
          return false;
        }

        if (
          isSubscript &&
          !rest.every((c) =>
            this.subscriptAtoms(c).every((a) => this.isAtom(a)),
          )
        ) {
          return false;
        }

        node = head;

        continue;
      }

      if (vocabulary.callTypes.has(node.type)) {
        const callee =
          vocabulary.child(node, vocabulary.fields.callee) ??
          new Subtree(node).namedChildren()[0] ??
          null;

        if (
          callee === null ||
          !vocabulary.calleeTypes.has(callee.type) ||
          !this.callArguments(node).every((a) => this.isAtom(a))
        ) {
          return false;
        }

        node = callee;

        continue;
      }

      return false;
    }
  }

  private isAccessorShape(fn: SyntaxNode): boolean {
    const vocabulary = this.vocabulary;
    const statements = this.statementsOf(fn);

    if (statements.length !== 1) {
      return false;
    }

    const statement = statements[0] as SyntaxNode;
    const isJump = vocabulary.jumpTypes.has(statement.type);

    if (
      isJump &&
      !vocabulary.returnKeywords.some((keyword) =>
        statement.text.startsWith(keyword),
      )
    ) {
      return false;
    }

    const expression =
      vocabulary.returnTypes.has(statement.type) || isJump
        ? (new Subtree(statement).namedChildren()[0] ?? null)
        : statement;

    return (
      expression !== null &&
      !vocabulary.expressionStatementTypes.has(expression.type) &&
      this.lookupChain(expression) &&
      !this.isBareIdentifier(expression)
    );
  }

  private isBareIdentifier(node: SyntaxNode): boolean {
    return (
      this.vocabulary.identifierTypes.has(node.type) &&
      !this.vocabulary.selfTypes.has(node.type)
    );
  }

  private isStoredValue(node: SyntaxNode, parameters: Set<string>): boolean {
    if (this.vocabulary.isLiteral(node.type)) {
      return true;
    }

    return (
      this.vocabulary.plainNameTypes.has(node.type) && parameters.has(node.text)
    );
  }

  private storesAParameter(
    start: SyntaxNode,
    parameters: Set<string>,
  ): boolean {
    const vocabulary = this.vocabulary;
    let node = start;

    if (
      vocabulary.expressionStatementTypes.has(node.type) &&
      node.namedChildCount === 1
    ) {
      node = new Subtree(node).namedChildren()[0] as SyntaxNode;
    }

    if (!vocabulary.assignmentTypes.has(node.type)) {
      return false;
    }

    const operator = vocabulary.child(node, vocabulary.fields.operator);

    if (
      operator !== null &&
      !vocabulary.assignmentOperators.has(operator.text)
    ) {
      return false;
    }

    let right = vocabulary.child(node, vocabulary.fields.assigned_value);

    if (
      right === null &&
      vocabulary.positionalAssignmentTypes.has(node.type) &&
      node.childCount >= 3
    ) {
      const children = new Subtree(node).children();

      if (
        !vocabulary.assignmentOperators.has((children[1] as SyntaxNode).text)
      ) {
        return false;
      }

      right = children.at(-1) as SyntaxNode;
    }

    return right !== null && this.isStoredValue(right, parameters);
  }

  private buildsFromParameters(
    node: SyntaxNode,
    parameters: Set<string>,
  ): boolean {
    const vocabulary = this.vocabulary;

    if (!vocabulary.structLiteralTypes.has(node.type)) {
      return false;
    }

    const initialisers = vocabulary.child(
      node,
      vocabulary.fields.initialiser_list,
    );

    if (initialisers === null) {
      return false;
    }

    const fields = new Subtree(initialisers)
      .namedChildren()
      .filter((c) => !vocabulary.isComment(c.type));

    if (
      fields.length === 0 ||
      fields.some(
        (c) =>
          !vocabulary.shorthandInitialiserTypes.has(c.type) &&
          !vocabulary.fieldInitialiserTypes.has(c.type),
      )
    ) {
      return false;
    }

    return fields.every((c) => {
      if (vocabulary.shorthandInitialiserTypes.has(c.type)) {
        return parameters.has(c.text);
      }

      const value = vocabulary.child(c, vocabulary.fields.initialiser_value);

      return (
        vocabulary.fieldInitialiserTypes.has(c.type) &&
        value !== null &&
        this.isStoredValue(value, parameters)
      );
    });
  }

  private isConstructorShape(fn: SyntaxNode): boolean {
    const statements = this.statementsOf(fn);

    if (statements.length === 0) {
      return false;
    }

    const parameters = this.parameterNames(fn);

    if (
      statements.length === 1 &&
      this.buildsFromParameters(statements[0] as SyntaxNode, parameters)
    ) {
      return true;
    }

    return statements.every((s) => this.storesAParameter(s, parameters));
  }
}
