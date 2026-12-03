import ts from "typescript";
import {
  APP,
  CLI,
  Lines,
  SENSOR_STRUCTURE,
  SourceTree,
  SyntaxNode,
} from "./source-tree.js";

const CORE = "packages/core/src";

const ROLES = [".entity.ts", ".value-object.ts"];

export class DomainTypesAreClasses {
  constructor(
    private readonly repositoryRoot: string,
    private readonly roots: string[] = [CORE, CLI, APP, SENSOR_STRUCTURE],
  ) {}

  violations(): string[] {
    return new Lines(
      new SourceTree(this.repositoryRoot)
        .files(this.roots)
        .filter(
          (file) => this.hasRole(file.path) && !this.exportsAClass(file.tree),
        )
        .map((file) => `${file.path}: exports no class`),
    ).sorted();
  }

  private hasRole(path: string): boolean {
    return ROLES.some((role) => path.endsWith(role));
  }

  private locallyExportedNames(tree: ts.SourceFile): Set<string> {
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

  private exportsAClass(tree: ts.SourceFile): boolean {
    const listed = this.locallyExportedNames(tree);

    return tree.statements.some(
      (statement) =>
        ts.isClassDeclaration(statement) &&
        (new SyntaxNode(statement).isExported() ||
          (statement.name !== undefined && listed.has(statement.name.text))),
    );
  }
}
