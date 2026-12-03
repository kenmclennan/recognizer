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

const ROLES = [
  ".entity.ts",
  ".value-object.ts",
  ".event.ts",
  ".specification.ts",
  ".repository.ts",
];

const MUTABLE_REFERENCES = ["Array", "Map", "Set", "Record"];

export class ReadonlyCollections {
  constructor(
    private readonly repositoryRoot: string,
    private readonly roots: readonly string[] = [
      CORE,
      CLI,
      APP,
      SENSOR_STRUCTURE,
    ],
  ) {}

  violations(): string[] {
    return new Lines(
      new SourceTree(this.repositoryRoot)
        .files(this.roots)
        .filter((file) => this.isDomainFile(file.path))
        .flatMap((file) => {
          const lines: string[] = [];

          new SyntaxNode(file.tree).each((node) => {
            const detail = this.violationOf(node);

            if (detail !== undefined) {
              lines.push(`${file.path}: ${detail}`);
            }
          });

          return lines;
        }),
    ).sorted();
  }

  private isDomainFile(path: string): boolean {
    return (
      path.split("/").includes("domain") ||
      ROLES.some((role) => path.endsWith(role))
    );
  }

  private violationOf(node: ts.Node): string | undefined {
    if (
      !(
        ts.isPropertyDeclaration(node) ||
        ts.isPropertySignature(node) ||
        ts.isParameter(node)
      ) ||
      !new SyntaxNode(node).has(ts.SyntaxKind.ReadonlyKeyword)
    ) {
      return undefined;
    }

    const kind = this.mutableKindOf(node.type);

    if (kind === undefined) {
      return undefined;
    }

    return `${this.ownerOf(node)}.${node.name.getText()} is a readonly field holding a mutable ${kind}`;
  }

  private mutableKindOf(type: ts.TypeNode | undefined): string | undefined {
    if (type === undefined) {
      return undefined;
    }

    if (ts.isArrayTypeNode(type)) {
      return "Array";
    }

    if (ts.isTypeReferenceNode(type)) {
      const name = type.typeName.getText();

      return MUTABLE_REFERENCES.includes(name) ? name : undefined;
    }

    if (ts.isTypeLiteralNode(type)) {
      return type.members.some(
        (member) =>
          ts.isIndexSignatureDeclaration(member) &&
          !new SyntaxNode(member).has(ts.SyntaxKind.ReadonlyKeyword),
      )
        ? "index signature"
        : undefined;
    }

    if (ts.isUnionTypeNode(type) || ts.isIntersectionTypeNode(type)) {
      return type.types
        .map((member) => this.mutableKindOf(member))
        .find((kind) => kind !== undefined);
    }

    if (ts.isParenthesizedTypeNode(type)) {
      return this.mutableKindOf(type.type);
    }

    return undefined;
  }

  private ownerOf(field: ts.Node): string {
    let node: ts.Node | undefined = field.parent;

    while (node !== undefined) {
      if (
        (ts.isClassLike(node) ||
          ts.isInterfaceDeclaration(node) ||
          ts.isTypeAliasDeclaration(node)) &&
        node.name !== undefined
      ) {
        return node.name.text;
      }

      node = node.parent;
    }

    return "default";
  }
}
