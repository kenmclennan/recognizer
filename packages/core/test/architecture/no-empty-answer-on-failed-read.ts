import ts from "typescript";
import { APP, CLI, sorted, sourceFiles } from "./source-tree.js";

const CORE = "packages/core/src";

const READ_CALL = /^(read|parse|load|decode|stat)/i;

function eachOutsideFunctions(
  node: ts.Node,
  visit: (node: ts.Node) => void,
): void {
  ts.forEachChild(node, (child) => {
    if (ts.isFunctionLike(child)) {
      return;
    }

    visit(child);
    eachOutsideFunctions(child, visit);
  });
}

function calleeName(call: ts.CallExpression): string {
  const callee = call.expression;

  if (ts.isIdentifier(callee)) {
    return callee.text;
  }

  if (ts.isPropertyAccessExpression(callee)) {
    return callee.name.text;
  }

  return "";
}

function readsOrParses(block: ts.Block): boolean {
  let found = false;

  eachOutsideFunctions(block, (node) => {
    if (ts.isCallExpression(node) && READ_CALL.test(calleeName(node))) {
      found = true;
    }
  });

  return found;
}

function unwrapped(expression: ts.Expression): ts.Expression {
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

function isEmptyValue(expression: ts.Expression): boolean {
  const value = unwrapped(expression);

  return (
    value.kind === ts.SyntaxKind.NullKeyword ||
    value.kind === ts.SyntaxKind.FalseKeyword ||
    (ts.isIdentifier(value) && value.text === "undefined") ||
    (ts.isObjectLiteralExpression(value) && value.properties.length === 0) ||
    (ts.isArrayLiteralExpression(value) && value.elements.length === 0) ||
    (ts.isStringLiteral(value) && value.text === "")
  );
}

function answersEmpty(clause: ts.CatchClause): boolean {
  let empty = false;
  let throws = false;

  eachOutsideFunctions(clause.block, (node) => {
    if (ts.isThrowStatement(node)) {
      throws = true;
    }

    if (
      ts.isReturnStatement(node) &&
      node.expression !== undefined &&
      isEmptyValue(node.expression)
    ) {
      empty = true;
    }
  });

  return empty && !throws;
}

function nameOf(node: ts.Node): string | null {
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

function ownerOf(clause: ts.CatchClause): string {
  const names: string[] = [];
  let node: ts.Node | undefined = clause.parent;

  while (node !== undefined && !ts.isSourceFile(node)) {
    const name = nameOf(node);

    if (name !== null) {
      names.unshift(name);
    }

    node = node.parent;
  }

  return names.length > 0 ? names.join(".") : "(module)";
}

function emptyAnswers(tree: ts.SourceFile): string[] {
  const owners: string[] = [];
  const visit = (node: ts.Node): void => {
    if (
      ts.isCatchClause(node) &&
      readsOrParses(node.parent.tryBlock) &&
      answersEmpty(node)
    ) {
      owners.push(ownerOf(node));
    }

    ts.forEachChild(node, visit);
  };

  visit(tree);

  return owners;
}

export function noEmptyAnswerOnFailedRead(
  repositoryRoot: string,
  roots: string[] = [CORE, CLI, APP],
): string[] {
  return sorted(
    sourceFiles(repositoryRoot, roots).flatMap((file) =>
      emptyAnswers(file.tree).map((owner) => `${file.path}: ${owner}`),
    ),
  );
}
