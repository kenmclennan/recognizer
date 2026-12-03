import ts from "typescript";
import {
  APP,
  CLI,
  hasModifier,
  isExported,
  sorted,
  sourceFiles,
} from "./source-tree.js";

const CORE = "packages/core/src";

function exportedNames(tree: ts.SourceFile): Set<string> {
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

    if (
      ts.isExportAssignment(statement) &&
      ts.isIdentifier(statement.expression)
    ) {
      names.add(statement.expression.text);
    }
  }

  return names;
}

function storesState(declaration: ts.ConstructorDeclaration): boolean {
  return (
    declaration.parameters.some((parameter) =>
      ts.isParameterPropertyDeclaration(parameter, declaration),
    ) || (declaration.body?.statements.length ?? 0) > 0
  );
}

function isStaticMember(member: ts.ClassElement): boolean {
  if (ts.isClassStaticBlockDeclaration(member)) {
    return true;
  }

  if (ts.isConstructorDeclaration(member)) {
    return !storesState(member);
  }

  if (ts.isSemicolonClassElement(member)) {
    return true;
  }

  return hasModifier(member, ts.SyntaxKind.StaticKeyword);
}

function isStaticOnly(declaration: ts.ClassDeclaration): boolean {
  const members = declaration.members.filter(
    (member) =>
      !ts.isSemicolonClassElement(member) &&
      !ts.isConstructorDeclaration(member),
  );

  return (
    !(declaration.heritageClauses ?? []).some(
      (clause) => clause.token === ts.SyntaxKind.ExtendsKeyword,
    ) &&
    members.length > 0 &&
    declaration.members.every(isStaticMember)
  );
}

function staticOnlyClasses(tree: ts.SourceFile): string[] {
  const listed = exportedNames(tree);

  return tree.statements.flatMap((statement) => {
    if (!ts.isClassDeclaration(statement) || !isStaticOnly(statement)) {
      return [];
    }

    const name = statement.name?.text ?? "default";

    return isExported(statement) || listed.has(name) ? [name] : [];
  });
}

export function noStaticOnlyClasses(
  repositoryRoot: string,
  roots: string[] = [CORE, CLI, APP],
): string[] {
  return sorted(
    sourceFiles(repositoryRoot, roots).flatMap((file) =>
      staticOnlyClasses(file.tree).map((name) => `${file.path}: ${name}`),
    ),
  );
}
