import ts from "typescript";
import {
  APPLICATION,
  DOMAIN,
  Lines,
  SCANNED_ROOTS,
  SENSOR_STRUCTURE,
  SourceTree,
} from "./source-tree.js";

const CONTAINERS = new Set(["Promise", "Array", "ReadonlyArray"]);

abstract class RepositorySignatures {
  constructor(private readonly repositoryRoot: string) {}

  protected abstract readonly roots: readonly string[];

  protected abstract takes(type: ts.TypeNode): boolean;

  protected abstract returns(type: ts.TypeNode): boolean;

  violations(): string[] {
    return new Lines(
      new SourceTree(this.repositoryRoot)
        .files(this.roots)
        .flatMap((file) =>
          file.tree.statements.flatMap((statement) =>
            ts.isInterfaceDeclaration(statement) &&
            statement.name.text.endsWith("Repository")
              ? statement.members.flatMap((member) =>
                  this.methodViolations(statement.name.text, member).map(
                    (detail) => `${file.path}: ${detail}`,
                  ),
                )
              : [],
          ),
        ),
    ).sorted();
  }

  private methodViolations(
    repository: string,
    member: ts.TypeElement,
  ): string[] {
    const signature = this.signatureOf(member);

    if (signature === undefined) {
      return [];
    }

    const method = `${repository}.${member.name?.getText()}`;

    return [
      ...signature.parameters.flatMap((parameter) =>
        parameter.type !== undefined && this.takes(parameter.type)
          ? [
              `${method} takes ${parameter.name.getText()}: ${this.typeText(parameter.type)}`,
            ]
          : [],
      ),
      ...(signature.type !== undefined && this.returns(signature.type)
        ? [`${method} returns ${this.typeText(signature.type)}`]
        : []),
    ];
  }

  private signatureOf(
    member: ts.TypeElement,
  ): ts.SignatureDeclarationBase | undefined {
    if (ts.isMethodSignature(member)) {
      return member;
    }

    if (
      ts.isPropertySignature(member) &&
      member.type !== undefined &&
      ts.isFunctionTypeNode(member.type)
    ) {
      return member.type;
    }

    return undefined;
  }

  private typeText(type: ts.TypeNode): string {
    return type.getText().replace(/\s*\|\s*/g, " or ");
  }
}

export class RepositoriesTakeDomainTypes extends RepositorySignatures {
  protected readonly roots = [DOMAIN, APPLICATION];

  protected takes(type: ts.TypeNode): boolean {
    return (
      type.kind === ts.SyntaxKind.StringKeyword ||
      (ts.isArrayTypeNode(type) &&
        type.elementType.kind === ts.SyntaxKind.StringKeyword)
    );
  }

  protected returns(type: ts.TypeNode): boolean {
    if (this.isStringish(type)) {
      return true;
    }

    return (
      ts.isTypeReferenceNode(type) &&
      ts.isIdentifier(type.typeName) &&
      type.typeName.text === "Promise" &&
      type.typeArguments?.length === 1 &&
      type.typeArguments[0] !== undefined &&
      this.isStringish(type.typeArguments[0])
    );
  }

  private isStringish(type: ts.TypeNode): boolean {
    if (type.kind === ts.SyntaxKind.StringKeyword) {
      return true;
    }

    if (!ts.isUnionTypeNode(type)) {
      return false;
    }

    const absent = (member: ts.TypeNode) =>
      member.kind === ts.SyntaxKind.UndefinedKeyword ||
      (ts.isLiteralTypeNode(member) &&
        member.literal.kind === ts.SyntaxKind.NullKeyword);
    const others = type.types.filter((member) => !absent(member));

    return (
      others.length === 1 &&
      others.length < type.types.length &&
      others[0]?.kind === ts.SyntaxKind.StringKeyword
    );
  }
}

export class RepositoriesTakeTypedValues extends RepositorySignatures {
  protected readonly roots = [...SCANNED_ROOTS, SENSOR_STRUCTURE];

  protected takes(type: ts.TypeNode): boolean {
    return this.isUntyped(type);
  }

  protected returns(type: ts.TypeNode): boolean {
    return this.isUntyped(type);
  }

  private isUntyped(type: ts.TypeNode): boolean {
    if (
      type.kind === ts.SyntaxKind.UnknownKeyword ||
      type.kind === ts.SyntaxKind.AnyKeyword ||
      type.kind === ts.SyntaxKind.ObjectKeyword
    ) {
      return true;
    }

    if (ts.isUnionTypeNode(type) || ts.isIntersectionTypeNode(type)) {
      return type.types.some((member) => this.isUntyped(member));
    }

    if (ts.isParenthesizedTypeNode(type) || ts.isTypeOperatorNode(type)) {
      return this.isUntyped(type.type);
    }

    if (ts.isArrayTypeNode(type)) {
      return this.isUntyped(type.elementType);
    }

    if (!ts.isTypeReferenceNode(type) || !ts.isIdentifier(type.typeName)) {
      return false;
    }

    const name = type.typeName.text;
    const inner =
      type.typeArguments?.length === 1 ? type.typeArguments[0] : undefined;

    return (
      name === "Record" ||
      (CONTAINERS.has(name) && inner !== undefined && this.isUntyped(inner))
    );
  }
}
