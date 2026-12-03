import ts from "typescript";
import {
  APP,
  CLI,
  isExported,
  SENSOR_STRUCTURE,
  sorted,
  sourceFiles,
} from "./source-tree.js";

const CORE = "packages/core/src";

const ROLES = [".entity.ts", ".value-object.ts"];

function hasRole(path: string): boolean {
  return ROLES.some((role) => path.endsWith(role));
}

function locallyExportedNames(tree: ts.SourceFile): Set<string> {
  const names = new Set<string>();

  for (const statement of tree.statements) {
    if (
      ts.isExportDeclaration(statement) &&
      statement.moduleSpecifier === undefined &&
      statement.exportClause !== undefined &&
      ts.isNamedExports(statement.exportClause)
    ) {
      for (const element of statement.exportClause.elements) {
        names.add((element.propertyName ?? element.name).text);
      }
    }
  }

  return names;
}

function exportsAClass(tree: ts.SourceFile): boolean {
  const listed = locallyExportedNames(tree);

  return tree.statements.some(
    (statement) =>
      ts.isClassDeclaration(statement) &&
      (isExported(statement) ||
        (statement.name !== undefined && listed.has(statement.name.text))),
  );
}

export function domainTypesAreClasses(
  repositoryRoot: string,
  roots: string[] = [CORE, CLI, APP, SENSOR_STRUCTURE],
): string[] {
  return sorted(
    sourceFiles(repositoryRoot, roots)
      .filter((file) => hasRole(file.path) && !exportsAClass(file.tree))
      .map((file) => `${file.path}: exports no class`),
  );
}
