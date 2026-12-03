import { posix } from "node:path";
import ts from "typescript";
import {
  APP,
  CLI,
  Lines,
  SCANNED_ROOTS,
  SENSOR_STRUCTURE,
  type SourceFile,
  SourceTree,
  SyntaxNode,
  TreePath,
} from "./source-tree.js";

const ADAPTERS = [`${CLI}/adapters`, `${SENSOR_STRUCTURE}/adapters`];

export class OneCompositionRoot {
  constructor(private readonly repositoryRoot: string) {}

  violations(): string[] {
    const files = new SourceTree(this.repositoryRoot).files([
      ...SCANNED_ROOTS,
      SENSOR_STRUCTURE,
    ]);
    const adapters = this.adapterClasses(files);

    return new Lines(
      files.flatMap((file) => {
        const lines: string[] = [];

        new SyntaxNode(file.tree).each((node) => {
          if (
            ts.isNewExpression(node) &&
            ts.isIdentifier(node.expression) &&
            adapters.has(node.expression.text)
          ) {
            lines.push(
              `${file.path}: new ${node.expression.text}${this.isFallback(node) ? " (?? fallback)" : ""}`,
            );
          }
        });

        return lines;
      }),
    ).sorted();
  }

  private declaredClasses(file: SourceFile, suffix: string): string[] {
    const names: string[] = [];

    new SyntaxNode(file.tree).each((node) => {
      if (ts.isClassDeclaration(node) && node.name?.text.endsWith(suffix)) {
        names.push(node.name.text);
      }
    });

    return names;
  }

  private adapterClasses(files: SourceFile[]): Set<string> {
    return new Set(
      files.flatMap((file) => {
        if (ADAPTERS.some((root) => new TreePath(file.path).isUnder(root))) {
          return this.declaredClasses(file, "Adapter");
        }

        return posix.dirname(file.path) === APP &&
          file.path.endsWith("-source.ts")
          ? this.declaredClasses(file, "Source")
          : [];
      }),
    );
  }

  private isChainHead(node: ts.Node, parent: ts.Node): boolean {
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

  private isFallback(expression: ts.NewExpression): boolean {
    let node: ts.Node = expression;

    while (this.isChainHead(node, node.parent)) {
      node = node.parent;
    }

    const parent = node.parent;

    return (
      ts.isBinaryExpression(parent) &&
      parent.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken &&
      parent.right === node
    );
  }
}
