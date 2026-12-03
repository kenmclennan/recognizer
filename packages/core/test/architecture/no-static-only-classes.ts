import ts from "typescript";
import { APP, CLI, Lines, SourceTree, SyntaxNode } from "./source-tree.js";

const CORE = "packages/core/src";

export class NoStaticOnlyClasses {
  constructor(
    private readonly repositoryRoot: string,
    private readonly roots: string[] = [CORE, CLI, APP],
  ) {}

  violations(): string[] {
    return new Lines(
      new SourceTree(this.repositoryRoot)
        .files(this.roots)
        .flatMap((file) =>
          this.staticOnlyClasses(file.tree).map(
            (name) => `${file.path}: ${name}`,
          ),
        ),
    ).sorted();
  }

  private exportedNames(tree: ts.SourceFile): Set<string> {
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

  private storesState(declaration: ts.ConstructorDeclaration): boolean {
    return (
      declaration.parameters.some((parameter) =>
        ts.isParameterPropertyDeclaration(parameter, declaration),
      ) || (declaration.body?.statements.length ?? 0) > 0
    );
  }

  private isStaticMember(member: ts.ClassElement): boolean {
    if (ts.isClassStaticBlockDeclaration(member)) {
      return true;
    }

    if (ts.isConstructorDeclaration(member)) {
      return !this.storesState(member);
    }

    if (ts.isSemicolonClassElement(member)) {
      return true;
    }

    return new SyntaxNode(member).has(ts.SyntaxKind.StaticKeyword);
  }

  private isStaticOnly(declaration: ts.ClassDeclaration): boolean {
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
      declaration.members.every((member) => this.isStaticMember(member))
    );
  }

  private staticOnlyClasses(tree: ts.SourceFile): string[] {
    const listed = this.exportedNames(tree);

    return tree.statements.flatMap((statement) => {
      if (!ts.isClassDeclaration(statement) || !this.isStaticOnly(statement)) {
        return [];
      }

      const name = statement.name?.text ?? "default";

      return new SyntaxNode(statement).isExported() || listed.has(name)
        ? [name]
        : [];
    });
  }
}
