import ts from "typescript";
import {
  eachNode,
  SCANNED_ROOTS,
  SENSOR_STRUCTURE,
  sorted,
  sourceFiles,
} from "./source-tree.js";

export const SENSOR_CONFIG_ENTRY_HOME =
  "packages/core/src/domain/configuration/sensor-config-entry.value-object.ts";

function asksForCommand(node: ts.Node): boolean {
  return (
    ts.isBinaryExpression(node) &&
    node.operatorToken.kind === ts.SyntaxKind.InKeyword &&
    ts.isStringLiteralLike(node.left) &&
    node.left.text === "command"
  );
}

export function sensorConfigEntryRuleHome(
  repositoryRoot: string,
  roots: string[] = [...SCANNED_ROOTS, SENSOR_STRUCTURE],
): string[] {
  return sorted(
    sourceFiles(repositoryRoot, roots)
      .filter((file) => file.path !== SENSOR_CONFIG_ENTRY_HOME)
      .flatMap((file) => {
        const lines: string[] = [];

        eachNode(file.tree, (node) => {
          if (asksForCommand(node)) {
            lines.push(`${file.path}: "command" in`);
          }
        });

        return lines;
      }),
  );
}
