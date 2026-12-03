import ts from "typescript";
import {
  APP,
  APPLICATION,
  CLI,
  Lines,
  SourceTree,
  TreePath,
} from "./source-tree.js";

export class NoHelperFiles {
  constructor(
    private readonly repositoryRoot: string,
    private readonly roots: string[] = [APPLICATION, CLI, APP],
  ) {}

  violations(): string[] {
    return new Lines(
      new SourceTree(this.repositoryRoot).files(this.roots).flatMap((file) => {
        if (this.isUnderInternal(file.path)) {
          return [`${file.path}: under internal/`];
        }

        return this.declaresAType(file.tree)
          ? []
          : [`${file.path}: declares no class, interface or type`];
      }),
    ).sorted();
  }

  private isUnderInternal(path: string): boolean {
    return (
      new TreePath(path).isUnder(APPLICATION) &&
      path
        .slice(APPLICATION.length + 1)
        .split("/")
        .slice(0, -1)
        .includes("internal")
    );
  }

  private declaresAType(tree: ts.SourceFile): boolean {
    return tree.statements.some(
      (statement) =>
        ts.isClassDeclaration(statement) ||
        ts.isInterfaceDeclaration(statement) ||
        ts.isTypeAliasDeclaration(statement),
    );
  }
}
