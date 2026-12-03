import ts from "typescript";
import {
  Lines,
  SCANNED_ROOTS,
  SENSOR_STRUCTURE,
  SourceTree,
  SyntaxNode,
} from "./source-tree.js";

export const SENSOR_CONFIG_ENTRY_HOME =
  "packages/core/src/domain/configuration/sensor-config-entry.value-object.ts";

export class SensorConfigEntryRuleHome {
  constructor(
    private readonly repositoryRoot: string,
    private readonly roots: string[] = [...SCANNED_ROOTS, SENSOR_STRUCTURE],
  ) {}

  violations(): string[] {
    return new Lines(
      new SourceTree(this.repositoryRoot)
        .files(this.roots)
        .filter((file) => file.path !== SENSOR_CONFIG_ENTRY_HOME)
        .flatMap((file) => {
          const lines: string[] = [];

          new SyntaxNode(file.tree).each((node) => {
            if (this.asksForCommand(node)) {
              lines.push(`${file.path}: "command" in`);
            }
          });

          return lines;
        }),
    ).sorted();
  }

  private asksForCommand(node: ts.Node): boolean {
    return (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.InKeyword &&
      ts.isStringLiteralLike(node.left) &&
      node.left.text === "command"
    );
  }
}
