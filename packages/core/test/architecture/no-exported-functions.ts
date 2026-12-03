import ts from "typescript";
import { Lines, SCANNED_ROOTS, SourceTree, SyntaxNode } from "./source-tree.js";

export class NoExportedFunctions {
  constructor(
    private readonly repositoryRoot: string,
    private readonly roots: string[] = SCANNED_ROOTS,
  ) {}

  violations(): string[] {
    return new Lines(
      new SourceTree(this.repositoryRoot)
        .files(this.roots)
        .flatMap((file) =>
          this.exportedFunctions(file.tree).map(
            (name) => `${file.path}: ${name}`,
          ),
        ),
    ).sorted();
  }

  private isFunctionValue(expression: ts.Expression | undefined): boolean {
    if (expression === undefined) {
      return false;
    }

    let inner = expression;

    while (ts.isParenthesizedExpression(inner)) {
      inner = inner.expression;
    }

    return ts.isArrowFunction(inner) || ts.isFunctionExpression(inner);
  }

  private localFunctions(tree: ts.SourceFile): Set<string> {
    const names = new Set<string>();

    for (const statement of tree.statements) {
      if (new SyntaxNode(statement).isExported()) {
        continue;
      }

      if (ts.isFunctionDeclaration(statement) && statement.name) {
        names.add(statement.name.text);
      }

      if (ts.isVariableStatement(statement)) {
        for (const declaration of statement.declarationList.declarations) {
          if (
            ts.isIdentifier(declaration.name) &&
            this.isFunctionValue(declaration.initializer)
          ) {
            names.add(declaration.name.text);
          }
        }
      }
    }

    return names;
  }

  private exportedFunctions(tree: ts.SourceFile): string[] {
    const local = this.localFunctions(tree);

    return tree.statements.flatMap((statement) => {
      if (
        ts.isFunctionDeclaration(statement) &&
        new SyntaxNode(statement).isExported()
      ) {
        return new SyntaxNode(statement).has(ts.SyntaxKind.DefaultKeyword)
          ? ["default"]
          : [statement.name?.text ?? "default"];
      }

      if (
        ts.isVariableStatement(statement) &&
        new SyntaxNode(statement).isExported()
      ) {
        return statement.declarationList.declarations.flatMap((declaration) =>
          ts.isIdentifier(declaration.name) &&
          this.isFunctionValue(declaration.initializer)
            ? [declaration.name.text]
            : [],
        );
      }

      if (
        ts.isExportAssignment(statement) &&
        !statement.isExportEquals &&
        this.isFunctionValue(statement.expression)
      ) {
        return ["default"];
      }

      if (
        ts.isExportDeclaration(statement) &&
        statement.moduleSpecifier === undefined &&
        statement.exportClause !== undefined &&
        ts.isNamedExports(statement.exportClause)
      ) {
        return statement.exportClause.elements.flatMap((element) =>
          local.has((element.propertyName ?? element.name).getText())
            ? [element.name.getText()]
            : [],
        );
      }

      return [];
    });
  }
}
