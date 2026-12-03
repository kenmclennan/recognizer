import ts from "typescript";
import { APP, CLI, Lines, SourceTree } from "./source-tree.js";

const CORE = "packages/core/src";

const READ_CALL = /^(read|parse|load|decode|stat)/i;

export class NoEmptyAnswerOnFailedRead {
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

  private eachOutsideFunctions(
    node: ts.Node,
    visit: (node: ts.Node) => void,
  ): void {
    ts.forEachChild(node, (child) => {
      if (ts.isFunctionLike(child)) {
        return;
      }

      visit(child);
      this.eachOutsideFunctions(child, visit);
    });
  }

  private calleeName(call: ts.CallExpression): string {
    const callee = call.expression;

    if (ts.isIdentifier(callee)) {
      return callee.text;
    }

    if (ts.isPropertyAccessExpression(callee)) {
      return callee.name.text;
    }

    return "";
  }

  private readsOrParses(block: ts.Block): boolean {
    let found = false;

    this.eachOutsideFunctions(block, (node) => {
      if (ts.isCallExpression(node) && READ_CALL.test(this.calleeName(node))) {
        found = true;
      }
    });

    return found;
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
      (ts.isStringLiteral(value) && value.text === "")
    );
  }

  private answersEmpty(clause: ts.CatchClause): boolean {
    let empty = false;
    let throws = false;

    this.eachOutsideFunctions(clause.block, (node) => {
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

  private ownerOf(clause: ts.CatchClause): string {
    const names: string[] = [];
    let node: ts.Node | undefined = clause.parent;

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
    const visit = (node: ts.Node): void => {
      if (
        ts.isCatchClause(node) &&
        this.readsOrParses(node.parent.tryBlock) &&
        this.answersEmpty(node)
      ) {
        owners.push(this.ownerOf(node));
      }

      ts.forEachChild(node, visit);
    };

    visit(tree);

    return owners;
  }
}
