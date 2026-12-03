import ts from "typescript";
import { Lines, SCANNED_ROOTS, SourceTree } from "./source-tree.js";

export class NoObjectLiteralsOfFunctions {
  constructor(
    private readonly repositoryRoot: string,
    private readonly roots: string[] = SCANNED_ROOTS,
  ) {}

  violations(): string[] {
    return new Lines(
      new SourceTree(this.repositoryRoot)
        .files(this.roots)
        .flatMap((file) =>
          this.objectLiteralsOfFunctions(file.tree).map(
            (name) => `${file.path}: ${name}`,
          ),
        ),
    ).sorted();
  }

  private unwrapped(expression: ts.Expression): ts.Expression {
    let inner = expression;

    while (
      ts.isParenthesizedExpression(inner) ||
      ts.isAsExpression(inner) ||
      ts.isSatisfiesExpression(inner) ||
      ts.isTypeAssertionExpression(inner)
    ) {
      inner = inner.expression;
    }

    return inner;
  }

  private isFunctionValue(expression: ts.Expression): boolean {
    const inner = this.unwrapped(expression);

    return ts.isArrowFunction(inner) || ts.isFunctionExpression(inner);
  }

  private isFunctionProperty(property: ts.ObjectLiteralElementLike): boolean {
    if (
      ts.isMethodDeclaration(property) ||
      ts.isGetAccessorDeclaration(property) ||
      ts.isSetAccessorDeclaration(property)
    ) {
      return true;
    }

    return (
      ts.isPropertyAssignment(property) &&
      this.isFunctionValue(property.initializer)
    );
  }

  private holdsFunctions(expression: ts.Expression | undefined): boolean {
    if (expression === undefined) {
      return false;
    }

    const inner = this.unwrapped(expression);

    return (
      ts.isObjectLiteralExpression(inner) &&
      inner.properties.some((property) => this.isFunctionProperty(property))
    );
  }

  private objectLiteralsOfFunctions(tree: ts.SourceFile): string[] {
    return tree.statements.flatMap((statement) => {
      if (ts.isVariableStatement(statement)) {
        return statement.declarationList.declarations.flatMap((declaration) =>
          ts.isIdentifier(declaration.name) &&
          this.holdsFunctions(declaration.initializer)
            ? [declaration.name.text]
            : [],
        );
      }

      if (
        ts.isExportAssignment(statement) &&
        this.holdsFunctions(statement.expression)
      ) {
        return ["default"];
      }

      return [];
    });
  }
}
