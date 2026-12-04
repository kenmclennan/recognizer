import ts from "typescript";
import {
  Lines,
  SCANNED_ROOTS,
  SENSOR_STRUCTURE,
  SourceTree,
  SyntaxNode,
} from "./source-tree.js";

export const STALENESS_HOME =
  "packages/core/src/domain/sensing/staleness.value-object.ts";

export class OneStalenessRule {
  constructor(
    private readonly repositoryRoot: string,
    private readonly roots: string[] = [...SCANNED_ROOTS, SENSOR_STRUCTURE],
  ) {}

  violations(): string[] {
    return new Lines(
      new SourceTree(this.repositoryRoot)
        .files(this.roots)
        .filter((file) => file.path !== STALENESS_HOME)
        .flatMap((file) => {
          const lines: string[] = [];

          new SyntaxNode(file.tree).each((node) => {
            if (this.comparesARecordedInput(node)) {
              lines.push(`${file.path}: compares a recorded input`);
            }
          });

          return lines;
        }),
    ).sorted();
  }

  private comparesARecordedInput(node: ts.Node): boolean {
    if (!ts.isBinaryExpression(node) || !this.isEquality(node)) {
      return false;
    }

    const sides = [node.left, node.right];

    return (
      sides.some((side) => this.readsAnInput(side)) &&
      !sides.some((side) => this.isUndefined(side))
    );
  }

  private isEquality(node: ts.BinaryExpression): boolean {
    return [
      ts.SyntaxKind.EqualsEqualsEqualsToken,
      ts.SyntaxKind.ExclamationEqualsEqualsToken,
      ts.SyntaxKind.EqualsEqualsToken,
      ts.SyntaxKind.ExclamationEqualsToken,
    ].includes(node.operatorToken.kind);
  }

  private readsAnInput(node: ts.Expression): boolean {
    return (
      ts.isElementAccessExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === "inputs"
    );
  }

  private isUndefined(node: ts.Expression): boolean {
    return ts.isIdentifier(node) && node.text === "undefined";
  }
}
