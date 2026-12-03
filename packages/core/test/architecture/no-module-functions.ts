import ts from "typescript";
import {
  hasModifier,
  SCANNED_ROOTS,
  sorted,
  sourceFiles,
} from "./source-tree.js";

function isFunctionValue(expression: ts.Expression | undefined): boolean {
  if (expression === undefined) {
    return false;
  }

  let inner = expression;

  while (ts.isParenthesizedExpression(inner)) {
    inner = inner.expression;
  }

  return ts.isArrowFunction(inner) || ts.isFunctionExpression(inner);
}

function isConst(statement: ts.VariableStatement): boolean {
  return (
    (statement.declarationList.flags & ts.NodeFlags.Const) ===
    ts.NodeFlags.Const
  );
}

function moduleFunctions(tree: ts.SourceFile): string[] {
  return tree.statements.flatMap((statement) => {
    if (ts.isFunctionDeclaration(statement) && statement.body !== undefined) {
      return [
        statement.name?.text ??
          (hasModifier(statement, ts.SyntaxKind.DefaultKeyword)
            ? "default"
            : "anonymous"),
      ];
    }

    if (ts.isVariableStatement(statement) && isConst(statement)) {
      return statement.declarationList.declarations.flatMap((declaration) =>
        ts.isIdentifier(declaration.name) &&
        isFunctionValue(declaration.initializer)
          ? [declaration.name.text]
          : [],
      );
    }

    return [];
  });
}

export function noModuleFunctions(
  repositoryRoot: string,
  roots: string[] = SCANNED_ROOTS,
): string[] {
  return sorted(
    sourceFiles(repositoryRoot, roots).flatMap((file) =>
      moduleFunctions(file.tree).map((name) => `${file.path}: ${name}`),
    ),
  );
}
