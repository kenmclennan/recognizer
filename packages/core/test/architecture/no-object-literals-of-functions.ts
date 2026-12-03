import ts from "typescript";
import { SCANNED_ROOTS, sorted, sourceFiles } from "./source-tree.js";

function unwrapped(expression: ts.Expression): ts.Expression {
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

function isFunctionValue(expression: ts.Expression): boolean {
  const inner = unwrapped(expression);

  return ts.isArrowFunction(inner) || ts.isFunctionExpression(inner);
}

function isFunctionProperty(property: ts.ObjectLiteralElementLike): boolean {
  if (
    ts.isMethodDeclaration(property) ||
    ts.isGetAccessorDeclaration(property) ||
    ts.isSetAccessorDeclaration(property)
  ) {
    return true;
  }

  return (
    ts.isPropertyAssignment(property) && isFunctionValue(property.initializer)
  );
}

function holdsFunctions(expression: ts.Expression | undefined): boolean {
  if (expression === undefined) {
    return false;
  }

  const inner = unwrapped(expression);

  return (
    ts.isObjectLiteralExpression(inner) &&
    inner.properties.some(isFunctionProperty)
  );
}

function objectLiteralsOfFunctions(tree: ts.SourceFile): string[] {
  return tree.statements.flatMap((statement) => {
    if (ts.isVariableStatement(statement)) {
      return statement.declarationList.declarations.flatMap((declaration) =>
        ts.isIdentifier(declaration.name) &&
        holdsFunctions(declaration.initializer)
          ? [declaration.name.text]
          : [],
      );
    }

    if (
      ts.isExportAssignment(statement) &&
      holdsFunctions(statement.expression)
    ) {
      return ["default"];
    }

    return [];
  });
}

export function noObjectLiteralsOfFunctions(
  repositoryRoot: string,
  roots: string[] = SCANNED_ROOTS,
): string[] {
  return sorted(
    sourceFiles(repositoryRoot, roots).flatMap((file) =>
      objectLiteralsOfFunctions(file.tree).map(
        (name) => `${file.path}: ${name}`,
      ),
    ),
  );
}
