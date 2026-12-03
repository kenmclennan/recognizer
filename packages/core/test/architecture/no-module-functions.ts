import ts from "typescript";
import { Lines, SCANNED_ROOTS, SourceTree, SyntaxNode } from "./source-tree.js";

export class NoModuleFunctions {
  constructor(
    private readonly repositoryRoot: string,
    private readonly roots: string[] = SCANNED_ROOTS,
  ) {}

  violations(): string[] {
    return new Lines(
      new SourceTree(this.repositoryRoot)
        .files(this.roots)
        .flatMap((file) =>
          this.moduleFunctions(file.tree).map(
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

  private isConst(statement: ts.VariableStatement): boolean {
    return (
      (statement.declarationList.flags & ts.NodeFlags.Const) ===
      ts.NodeFlags.Const
    );
  }

  private moduleFunctions(tree: ts.SourceFile): string[] {
    return tree.statements.flatMap((statement) => {
      if (ts.isFunctionDeclaration(statement) && statement.body !== undefined) {
        return [
          statement.name?.text ??
            (new SyntaxNode(statement).has(ts.SyntaxKind.DefaultKeyword)
              ? "default"
              : "anonymous"),
        ];
      }

      if (ts.isVariableStatement(statement) && this.isConst(statement)) {
        return statement.declarationList.declarations.flatMap((declaration) =>
          ts.isIdentifier(declaration.name) &&
          this.isFunctionValue(declaration.initializer)
            ? [declaration.name.text]
            : [],
        );
      }

      return [];
    });
  }
}
