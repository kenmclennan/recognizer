import ts from "typescript";
import { DOMAIN, Lines, SourceTree, SyntaxNode } from "./source-tree.js";

const ID_NAMES = ["root", "commit", "sensor", "path"];

export class DomainFieldsAndIds {
  constructor(private readonly repositoryRoot: string) {}

  violations(): string[] {
    return new Lines(
      new SourceTree(this.repositoryRoot).files([DOMAIN]).flatMap((file) => {
        const lines: string[] = [];

        new SyntaxNode(file.tree).each((node) => {
          for (const detail of [
            ...this.mutableFields(node),
            ...this.rawStringIds(node),
          ]) {
            lines.push(`${file.path}: ${detail}`);
          }
        });

        return lines;
      }),
    ).sorted();
  }

  private isReadonly(node: ts.Node): boolean {
    return new SyntaxNode(node).has(ts.SyntaxKind.ReadonlyKeyword);
  }

  private nameOf(node: ts.Node | undefined): string | undefined {
    if (node === undefined) {
      return undefined;
    }

    const name = (node as { name?: ts.Node }).name;

    return name === undefined ? undefined : name.getText();
  }

  private ownerOf(member: ts.Node): string {
    return this.nameOf(member.parent) ?? "default";
  }

  private mutableFields(node: ts.Node): string[] {
    if (ts.isPropertyDeclaration(node) && !this.isReadonly(node)) {
      return [`${this.ownerOf(node)}.${node.name.getText()} is not readonly`];
    }

    if (ts.isPropertySignature(node) && !this.isReadonly(node)) {
      const parent = node.parent;

      if (ts.isInterfaceDeclaration(parent)) {
        return [`${parent.name.text}.${node.name.getText()} is not readonly`];
      }

      if (
        ts.isTypeLiteralNode(parent) &&
        ts.isTypeAliasDeclaration(parent.parent) &&
        parent.parent.type === parent
      ) {
        return [
          `${parent.parent.name.text}.${node.name.getText()} is not readonly`,
        ];
      }
    }

    return [];
  }

  private functionName(fn: ts.Node): string {
    if (ts.isConstructorDeclaration(fn)) {
      return "constructor";
    }

    const own = this.nameOf(fn);

    if (own !== undefined) {
      return own;
    }

    return this.nameOf(fn.parent) ?? "anonymous";
  }

  private rawStringIds(node: ts.Node): string[] {
    if (
      ts.isParameter(node) &&
      ts.isIdentifier(node.name) &&
      ID_NAMES.includes(node.name.text) &&
      node.type?.kind === ts.SyntaxKind.StringKeyword
    ) {
      return [`${this.functionName(node.parent)}(${node.name.text}: string)`];
    }

    return [];
  }
}
