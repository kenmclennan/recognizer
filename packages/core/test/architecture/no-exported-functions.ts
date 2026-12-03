import ts from "typescript";
import {
  hasModifier,
  isExported,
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

function localFunctions(tree: ts.SourceFile): Set<string> {
  const names = new Set<string>();

  for (const statement of tree.statements) {
    if (isExported(statement)) {
      continue;
    }

    if (ts.isFunctionDeclaration(statement) && statement.name) {
      names.add(statement.name.text);
    }

    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (
          ts.isIdentifier(declaration.name) &&
          isFunctionValue(declaration.initializer)
        ) {
          names.add(declaration.name.text);
        }
      }
    }
  }

  return names;
}

function exportedFunctions(tree: ts.SourceFile): string[] {
  const local = localFunctions(tree);

  return tree.statements.flatMap((statement) => {
    if (ts.isFunctionDeclaration(statement) && isExported(statement)) {
      return hasModifier(statement, ts.SyntaxKind.DefaultKeyword)
        ? ["default"]
        : [statement.name?.text ?? "default"];
    }

    if (ts.isVariableStatement(statement) && isExported(statement)) {
      return statement.declarationList.declarations.flatMap((declaration) =>
        ts.isIdentifier(declaration.name) &&
        isFunctionValue(declaration.initializer)
          ? [declaration.name.text]
          : [],
      );
    }

    if (
      ts.isExportAssignment(statement) &&
      !statement.isExportEquals &&
      isFunctionValue(statement.expression)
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

export function noExportedFunctions(
  repositoryRoot: string,
  roots: string[] = SCANNED_ROOTS,
): string[] {
  return sorted(
    sourceFiles(repositoryRoot, roots).flatMap((file) =>
      exportedFunctions(file.tree).map((name) => `${file.path}: ${name}`),
    ),
  );
}
