import { posix } from "node:path";
import ts from "typescript";
import {
  APP,
  CLI,
  eachNode,
  isUnder,
  SCANNED_ROOTS,
  SENSOR_STRUCTURE,
  type SourceFile,
  sorted,
  sourceFiles,
} from "./source-tree.js";

const ADAPTERS = [`${CLI}/adapters`, `${SENSOR_STRUCTURE}/adapters`];

function declaredClasses(file: SourceFile, suffix: string): string[] {
  const names: string[] = [];

  eachNode(file.tree, (node) => {
    if (ts.isClassDeclaration(node) && node.name?.text.endsWith(suffix)) {
      names.push(node.name.text);
    }
  });

  return names;
}

function adapterClasses(files: SourceFile[]): Set<string> {
  return new Set(
    files.flatMap((file) => {
      if (ADAPTERS.some((root) => isUnder(file.path, root))) {
        return declaredClasses(file, "Adapter");
      }

      return posix.dirname(file.path) === APP &&
        file.path.endsWith("-source.ts")
        ? declaredClasses(file, "Source")
        : [];
    }),
  );
}

function isChainHead(node: ts.Node, parent: ts.Node): boolean {
  if (
    ts.isPropertyAccessExpression(parent) ||
    ts.isCallExpression(parent) ||
    ts.isNonNullExpression(parent) ||
    ts.isAsExpression(parent)
  ) {
    return parent.expression === node;
  }

  return ts.isParenthesizedExpression(parent);
}

function isFallback(expression: ts.NewExpression): boolean {
  let node: ts.Node = expression;

  while (isChainHead(node, node.parent)) {
    node = node.parent;
  }

  const parent = node.parent;

  return (
    ts.isBinaryExpression(parent) &&
    parent.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken &&
    parent.right === node
  );
}

export function oneCompositionRoot(repositoryRoot: string): string[] {
  const files = sourceFiles(repositoryRoot, [
    ...SCANNED_ROOTS,
    SENSOR_STRUCTURE,
  ]);
  const adapters = adapterClasses(files);

  return sorted(
    files.flatMap((file) => {
      const lines: string[] = [];

      eachNode(file.tree, (node) => {
        if (
          ts.isNewExpression(node) &&
          ts.isIdentifier(node.expression) &&
          adapters.has(node.expression.text)
        ) {
          lines.push(
            `${file.path}: new ${node.expression.text}${isFallback(node) ? " (?? fallback)" : ""}`,
          );
        }
      });

      return lines;
    }),
  );
}
