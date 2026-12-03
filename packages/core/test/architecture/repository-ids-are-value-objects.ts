import ts from "typescript";
import {
  APPLICATION,
  DOMAIN,
  Lines,
  SourceTree,
  SyntaxNode,
} from "./source-tree.js";

const ID_WORDS = ["root", "repository", "commit", "head", "sha"];

export class RepositoryIdsAreValueObjects {
  constructor(private readonly repositoryRoot: string) {}

  violations(): string[] {
    return new Lines(
      new SourceTree(this.repositoryRoot)
        .files([DOMAIN, APPLICATION])
        .flatMap((file) => {
          const lines: string[] = [];

          new SyntaxNode(file.tree).each((node) => {
            const detail = this.stringId(node);

            if (detail !== undefined) {
              lines.push(`${file.path}: ${detail}`);
            }
          });

          return lines;
        }),
    ).sorted();
  }

  private stringId(node: ts.Node): string | undefined {
    if (
      !(
        ts.isParameter(node) ||
        ts.isPropertySignature(node) ||
        ts.isPropertyDeclaration(node)
      ) ||
      !ts.isIdentifier(node.name) ||
      !ID_WORDS.includes(this.lastWord(node.name.text)) ||
      !this.isStringTyped(node.type)
    ) {
      return undefined;
    }

    return `${this.ownerPath(node)} ${node.name.text}: ${node.type?.getText()}`;
  }

  private lastWord(name: string): string {
    const words = name.split(/(?=[A-Z])|_/);

    return (words[words.length - 1] ?? "").toLowerCase();
  }

  private isNullish(type: ts.TypeNode): boolean {
    return (
      type.kind === ts.SyntaxKind.UndefinedKeyword ||
      (ts.isLiteralTypeNode(type) &&
        type.literal.kind === ts.SyntaxKind.NullKeyword)
    );
  }

  private isStringTyped(type: ts.TypeNode | undefined): boolean {
    if (type === undefined) {
      return false;
    }

    if (type.kind === ts.SyntaxKind.StringKeyword) {
      return true;
    }

    if (ts.isArrayTypeNode(type)) {
      return this.isStringTyped(type.elementType);
    }

    if (ts.isUnionTypeNode(type)) {
      return (
        type.types.some(
          (member) => member.kind === ts.SyntaxKind.StringKeyword,
        ) &&
        type.types.every(
          (member) =>
            member.kind === ts.SyntaxKind.StringKeyword ||
            this.isNullish(member),
        )
      );
    }

    return false;
  }

  private declaredName(node: ts.Node): string | undefined {
    if (ts.isConstructorDeclaration(node)) {
      return "constructor";
    }

    const name = (node as { name?: ts.Node }).name;

    return name !== undefined && ts.isIdentifier(name) ? name.text : undefined;
  }

  private ownerPath(node: ts.Node): string {
    const names: string[] = [];

    for (let at = node.parent; !ts.isSourceFile(at); at = at.parent) {
      const name = this.declaredName(at);

      if (name !== undefined) {
        names.unshift(name);
      }
    }

    return names.length === 0 ? "default" : names.join(".");
  }
}
