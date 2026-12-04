import ts from "typescript";
import { APP, CLI, Lines, SourceTree, SyntaxNode } from "./source-tree.js";

const CORE = "packages/core/src";

const EMPTY_COLLECTIONS = new Set(["Map", "Set", "Array"]);

export class NoEmptyAnswerOnRejectedPromise {
  constructor(
    private readonly repositoryRoot: string,
    private readonly roots: string[] = [CORE, CLI, APP],
  ) {}

  violations(): string[] {
    return new Lines(
      new SourceTree(this.repositoryRoot)
        .files(this.roots)
        .flatMap((file) =>
          this.emptyAnswers(file.tree).map((owner) => `${file.path}: ${owner}`),
        ),
    ).sorted();
  }

  private unwrapped(expression: ts.Expression): ts.Expression {
    let inner = expression;

    while (
      ts.isParenthesizedExpression(inner) ||
      ts.isAsExpression(inner) ||
      ts.isSatisfiesExpression(inner) ||
      ts.isNonNullExpression(inner)
    ) {
      inner = inner.expression;
    }

    return inner;
  }

  private isEmptyValue(expression: ts.Expression): boolean {
    const value = this.unwrapped(expression);

    return (
      value.kind === ts.SyntaxKind.NullKeyword ||
      value.kind === ts.SyntaxKind.FalseKeyword ||
      (ts.isIdentifier(value) && value.text === "undefined") ||
      (ts.isObjectLiteralExpression(value) && value.properties.length === 0) ||
      (ts.isArrayLiteralExpression(value) && value.elements.length === 0) ||
      (ts.isStringLiteral(value) && value.text === "") ||
      (ts.isNoSubstitutionTemplateLiteral(value) && value.text === "") ||
      (ts.isNewExpression(value) &&
        ts.isIdentifier(value.expression) &&
        EMPTY_COLLECTIONS.has(value.expression.text) &&
        (value.arguments?.length ?? 0) === 0)
    );
  }

  private usesError(
    handler: ts.ArrowFunction | ts.FunctionExpression,
  ): boolean {
    const binding = handler.parameters[0]?.name;

    if (binding === undefined || !ts.isIdentifier(binding)) {
      return false;
    }

    let used = false;

    new SyntaxNode(handler.body).each((node) => {
      if (ts.isIdentifier(node) && node.text === binding.text) {
        used = true;
      }
    });

    return used;
  }

  private answersEmpty(
    handler: ts.ArrowFunction | ts.FunctionExpression,
  ): boolean {
    if (this.usesError(handler)) {
      return false;
    }

    const { body } = handler;

    if (!ts.isBlock(body)) {
      return this.isEmptyValue(body);
    }

    let empty = false;
    let throws = false;

    new SyntaxNode(body).each((node) => {
      if (ts.isThrowStatement(node)) {
        throws = true;
      }

      if (
        ts.isReturnStatement(node) &&
        node.expression !== undefined &&
        this.isEmptyValue(node.expression)
      ) {
        empty = true;
      }
    });

    return empty && !throws;
  }

  private rejectionHandler(
    call: ts.CallExpression,
  ): ts.ArrowFunction | ts.FunctionExpression | null {
    if (!ts.isPropertyAccessExpression(call.expression)) {
      return null;
    }

    const verb = call.expression.name.text;
    const handler =
      verb === "catch"
        ? call.arguments[0]
        : verb === "then"
          ? call.arguments[1]
          : undefined;

    if (handler === undefined) {
      return null;
    }

    const inner = this.unwrapped(handler);

    return ts.isArrowFunction(inner) || ts.isFunctionExpression(inner)
      ? inner
      : null;
  }

  private answerIsUsed(call: ts.CallExpression): boolean {
    let node: ts.Node = call;

    while (ts.isParenthesizedExpression(node.parent)) {
      node = node.parent;
    }

    return (
      !ts.isExpressionStatement(node.parent) &&
      !ts.isVoidExpression(node.parent)
    );
  }

  private nameOf(node: ts.Node): string | null {
    if (
      (ts.isMethodDeclaration(node) ||
        ts.isPropertyDeclaration(node) ||
        ts.isGetAccessorDeclaration(node) ||
        ts.isSetAccessorDeclaration(node) ||
        ts.isFunctionDeclaration(node) ||
        ts.isVariableDeclaration(node) ||
        ts.isPropertyAssignment(node)) &&
      node.name !== undefined
    ) {
      return node.name.getText();
    }

    if (ts.isConstructorDeclaration(node)) {
      return "constructor";
    }

    if (ts.isClassDeclaration(node)) {
      return node.name?.text ?? "default";
    }

    return null;
  }

  private ownerOf(call: ts.CallExpression): string {
    const names: string[] = [];
    let node: ts.Node | undefined = call.parent;

    while (node !== undefined && !ts.isSourceFile(node)) {
      const name = this.nameOf(node);

      if (name !== null) {
        names.unshift(name);
      }

      node = node.parent;
    }

    return names.length > 0 ? names.join(".") : "(module)";
  }

  private emptyAnswers(tree: ts.SourceFile): string[] {
    const owners: string[] = [];

    new SyntaxNode(tree).each((node) => {
      if (!ts.isCallExpression(node)) {
        return;
      }

      const handler = this.rejectionHandler(node);

      if (
        handler !== null &&
        this.answerIsUsed(node) &&
        this.answersEmpty(handler)
      ) {
        owners.push(this.ownerOf(node));
      }
    });

    return owners;
  }
}
