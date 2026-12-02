import ts from "typescript";
import {
  APPLICATION,
  DOMAIN,
  eachNode,
  sorted,
  sourceFiles,
} from "./source-tree.js";

const PROPERTY_NAMES = ["Date.now", "JSON.parse", "process.env"];
const SUBPROCESS_MODULES = ["child_process", "node:child_process"];

function moduleOf(node: ts.Node): string | undefined {
  if (
    (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
    node.moduleSpecifier !== undefined &&
    ts.isStringLiteral(node.moduleSpecifier)
  ) {
    return node.moduleSpecifier.text;
  }

  if (
    ts.isCallExpression(node) &&
    (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
      (ts.isIdentifier(node.expression) &&
        node.expression.text === "require")) &&
    node.arguments[0] !== undefined &&
    ts.isStringLiteralLike(node.arguments[0])
  ) {
    return node.arguments[0].text;
  }

  return undefined;
}

function forbidden(node: ts.Node): string | undefined {
  if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression)) {
    const name = `${node.expression.text}.${node.name.text}`;

    return PROPERTY_NAMES.includes(name) ? name : undefined;
  }

  if (
    ts.isNewExpression(node) &&
    ts.isIdentifier(node.expression) &&
    node.expression.text === "Date"
  ) {
    return "new Date";
  }

  const module = moduleOf(node);

  return module !== undefined && SUBPROCESS_MODULES.includes(module)
    ? "child_process"
    : undefined;
}

export function forbiddenNames(repositoryRoot: string): string[] {
  return sorted(
    sourceFiles(repositoryRoot, [DOMAIN, APPLICATION]).flatMap((file) => {
      const lines: string[] = [];

      eachNode(file.tree, (node) => {
        const name = forbidden(node);

        if (name !== undefined) {
          lines.push(`${file.path}: ${name}`);
        }
      });

      return lines;
    }),
  );
}
