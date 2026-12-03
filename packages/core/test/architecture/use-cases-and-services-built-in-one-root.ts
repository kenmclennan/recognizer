import ts from "typescript";
import {
  APP,
  CLI,
  eachNode,
  SENSOR_STRUCTURE,
  type SourceFile,
  sorted,
  sourceFiles,
} from "./source-tree.js";

const CORE = "packages/core/src";

const BUILT_ROLES = ["UseCase", "Service"];

function builtClasses(files: SourceFile[]): Set<string> {
  const names = new Set<string>();

  for (const file of files) {
    eachNode(file.tree, (node) => {
      const name = ts.isClassDeclaration(node) ? node.name?.text : undefined;

      if (name && BUILT_ROLES.some((role) => name.endsWith(role))) {
        names.add(name);
      }
    });
  }

  return names;
}

export function useCasesAndServicesBuiltInOneRoot(
  repositoryRoot: string,
  roots: string[] = [CORE, CLI, APP],
): string[] {
  const classes = builtClasses(
    sourceFiles(repositoryRoot, [CORE, CLI, APP, SENSOR_STRUCTURE]),
  );

  return sorted(
    sourceFiles(repositoryRoot, roots).flatMap((file) => {
      const lines: string[] = [];

      eachNode(file.tree, (node) => {
        if (
          ts.isNewExpression(node) &&
          ts.isIdentifier(node.expression) &&
          classes.has(node.expression.text)
        ) {
          lines.push(`${file.path}: new ${node.expression.text}`);
        }
      });

      return lines;
    }),
  );
}
