import ts from "typescript";
import {
  APP,
  APPLICATION,
  CLI,
  isUnder,
  sorted,
  sourceFiles,
} from "./source-tree.js";

function isUnderInternal(path: string): boolean {
  return (
    isUnder(path, APPLICATION) &&
    path
      .slice(APPLICATION.length + 1)
      .split("/")
      .slice(0, -1)
      .includes("internal")
  );
}

function declaresAType(tree: ts.SourceFile): boolean {
  return tree.statements.some(
    (statement) =>
      ts.isClassDeclaration(statement) ||
      ts.isInterfaceDeclaration(statement) ||
      ts.isTypeAliasDeclaration(statement),
  );
}

export function noHelperFiles(
  repositoryRoot: string,
  roots: string[] = [APPLICATION, CLI, APP],
): string[] {
  return sorted(
    sourceFiles(repositoryRoot, roots).flatMap((file) => {
      if (isUnderInternal(file.path)) {
        return [`${file.path}: under internal/`];
      }

      return declaresAType(file.tree)
        ? []
        : [`${file.path}: declares no class, interface or type`];
    }),
  );
}
