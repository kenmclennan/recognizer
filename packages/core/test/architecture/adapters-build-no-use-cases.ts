import ts from "typescript";
import {
  APP,
  CLI,
  eachNode,
  isUnder,
  SENSOR_STRUCTURE,
  type SourceFile,
  sorted,
  sourceFiles,
} from "./source-tree.js";

const CORE = "packages/core/src";

const ROOTS = [CORE, CLI, APP, SENSOR_STRUCTURE];

function useCases(files: SourceFile[]): Set<string> {
  const names = new Set<string>();

  for (const file of files) {
    eachNode(file.tree, (node) => {
      const name = ts.isClassDeclaration(node) ? node.name?.text : undefined;

      if (name?.endsWith("UseCase")) {
        names.add(name);
      }
    });
  }

  return names;
}

function isAdapterSide(path: string): boolean {
  return path.includes("/adapters/") || isUnder(path, APP);
}

export function adaptersBuildNoUseCases(repositoryRoot: string): string[] {
  const files = sourceFiles(repositoryRoot, ROOTS);
  const declared = useCases(files);

  return sorted(
    files
      .filter((file) => isAdapterSide(file.path))
      .flatMap((file) => {
        const lines: string[] = [];

        eachNode(file.tree, (node) => {
          if (
            ts.isNewExpression(node) &&
            ts.isIdentifier(node.expression) &&
            declared.has(node.expression.text)
          ) {
            lines.push(`${file.path}: new ${node.expression.text}`);
          }
        });

        return lines;
      }),
  );
}
