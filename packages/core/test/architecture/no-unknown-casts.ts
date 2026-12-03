import ts from "typescript";
import { Lines, SCANNED_ROOTS, SourceTree, SyntaxNode } from "./source-tree.js";

export class NoUnknownCasts {
  constructor(
    private readonly repositoryRoot: string,
    private readonly roots: readonly string[] = SCANNED_ROOTS,
  ) {}

  violations(): string[] {
    return new Lines(
      new SourceTree(this.repositoryRoot).files(this.roots).flatMap((file) => {
        const lines: string[] = [];

        new SyntaxNode(file.tree).each((node) => {
          if (this.isUnknownCast(node)) {
            lines.push(
              `${file.path}: as unknown as ${node.type.getText(file.tree)}`,
            );
          }
        });

        return lines;
      }),
    ).sorted();
  }

  private isUnknownCast(node: ts.Node): node is ts.AsExpression {
    return (
      ts.isAsExpression(node) &&
      ts.isAsExpression(node.expression) &&
      node.expression.type.kind === ts.SyntaxKind.UnknownKeyword
    );
  }
}
