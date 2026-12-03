import ts from "typescript";
import type { SourceFile } from "./source-tree.js";

const COLLABORATOR_SUFFIXES = ["Port", "Repository", "Service", "Adapter"];

const BAG_SUFFIXES = ["Ports", "Input", "Request"];

export class PortPath {
  constructor(readonly text: string) {}

  isPort(): boolean {
    return (
      this.text.endsWith(".port.ts") ||
      this.text.endsWith("-port.ts") ||
      this.text.endsWith(".repository.ts")
    );
  }
}

export class TypeShape {
  constructor(readonly type: ts.TypeNode) {}

  unwrapped(): ts.TypeNode {
    return ts.isParenthesizedTypeNode(this.type)
      ? new TypeShape(this.type.type).unwrapped()
      : this.type;
  }

  literals(): ts.TypeLiteralNode[] {
    const bare = this.unwrapped();

    if (ts.isTypeLiteralNode(bare)) {
      return [bare];
    }

    if (ts.isIntersectionTypeNode(bare)) {
      return bare.types.flatMap((member) => new TypeShape(member).literals());
    }

    return [];
  }

  isAbsent(): boolean {
    return (
      this.type.kind === ts.SyntaxKind.UndefinedKeyword ||
      (ts.isLiteralTypeNode(this.type) &&
        this.type.literal.kind === ts.SyntaxKind.NullKeyword)
    );
  }

  allowsAbsent(): boolean {
    const bare = this.unwrapped();

    return (
      ts.isUnionTypeNode(bare) &&
      bare.types.some(
        (member) => member.kind === ts.SyntaxKind.UndefinedKeyword,
      )
    );
  }
}

export class TypeReference {
  constructor(readonly node: ts.TypeReferenceNode) {}

  name(): string {
    return ts.isIdentifier(this.node.typeName)
      ? this.node.typeName.text
      : this.node.typeName.right.text;
  }
}

export class DependencySlot {
  constructor(readonly node: ts.ParameterDeclaration | ts.PropertySignature) {}

  absence(): string | undefined {
    if (ts.isParameter(this.node) && this.node.initializer !== undefined) {
      return "has a default";
    }

    if (
      this.node.questionToken !== undefined ||
      (this.node.type !== undefined &&
        new TypeShape(this.node.type).allowsAbsent())
    ) {
      return "is optional";
    }

    return undefined;
  }
}

export class Vocabulary {
  readonly collaborators: ReadonlySet<string>;
  readonly bags: ReadonlySet<string>;

  constructor(files: readonly SourceFile[]) {
    this.collaborators = new Set(
      files.flatMap((file) => this.collaboratorNames(file)),
    );
    this.bags = new Set([
      ...files.flatMap((file) => this.bagNames(file)),
      ...files.flatMap((file) => this.constructorTypeNames(file)),
    ]);
  }

  isCollaborator(type: ts.TypeNode | undefined): boolean {
    if (type === undefined) {
      return false;
    }

    const bare = new TypeShape(type).unwrapped();

    if (ts.isFunctionTypeNode(bare)) {
      return true;
    }

    if (ts.isUnionTypeNode(bare)) {
      return bare.types.some(
        (member) =>
          !new TypeShape(member).isAbsent() && this.isCollaborator(member),
      );
    }

    if (!ts.isTypeReferenceNode(bare)) {
      return false;
    }

    const name = new TypeReference(bare).name();

    return (
      this.collaborators.has(name) ||
      COLLABORATOR_SUFFIXES.some(
        (suffix) => name.endsWith(suffix) && name !== suffix,
      )
    );
  }

  private constructorTypeNames(file: SourceFile): string[] {
    return file.tree.statements.flatMap((statement) =>
      ts.isClassDeclaration(statement)
        ? statement.members.flatMap((member) =>
            ts.isConstructorDeclaration(member)
              ? member.parameters.flatMap((parameter) =>
                  parameter.type !== undefined &&
                  ts.isTypeReferenceNode(parameter.type)
                    ? [new TypeReference(parameter.type).name()]
                    : [],
                )
              : [],
          )
        : [],
    );
  }

  private hasBehaviour(members: readonly ts.TypeElement[]): boolean {
    return members.some(
      (member) =>
        ts.isMethodSignature(member) ||
        ts.isCallSignatureDeclaration(member) ||
        (ts.isPropertySignature(member) &&
          member.type !== undefined &&
          ts.isFunctionTypeNode(new TypeShape(member.type).unwrapped())),
    );
  }

  private declaresCollaborator(
    file: SourceFile,
    statement: ts.Statement,
  ): boolean {
    if (ts.isInterfaceDeclaration(statement)) {
      return (
        new PortPath(file.path).isPort() && this.hasBehaviour(statement.members)
      );
    }

    if (!ts.isTypeAliasDeclaration(statement)) {
      return false;
    }

    if (ts.isFunctionTypeNode(new TypeShape(statement.type).unwrapped())) {
      return true;
    }

    return (
      new PortPath(file.path).isPort() &&
      new TypeShape(statement.type)
        .literals()
        .some((literal) => this.hasBehaviour(literal.members))
    );
  }

  private collaboratorNames(file: SourceFile): string[] {
    return file.tree.statements.flatMap((statement) =>
      (ts.isInterfaceDeclaration(statement) ||
        ts.isTypeAliasDeclaration(statement)) &&
      this.declaresCollaborator(file, statement)
        ? [statement.name.text]
        : [],
    );
  }

  private bagNames(file: SourceFile): string[] {
    return file.tree.statements.flatMap((statement) =>
      (ts.isInterfaceDeclaration(statement) ||
        ts.isTypeAliasDeclaration(statement)) &&
      BAG_SUFFIXES.some((suffix) => statement.name.text.endsWith(suffix))
        ? [statement.name.text]
        : [],
    );
  }
}
