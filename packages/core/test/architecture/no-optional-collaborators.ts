import ts from "typescript";
import {
  DependencySlot,
  PortPath,
  TypeShape,
  Vocabulary,
} from "./collaborator-types.js";
import {
  Lines,
  SCANNED_ROOTS,
  type SourceFile,
  SourceTree,
} from "./source-tree.js";

export class NoOptionalCollaborators {
  constructor(
    private readonly repositoryRoot: string,
    private readonly roots: string[] = SCANNED_ROOTS,
  ) {}

  violations(): string[] {
    const tree = new SourceTree(this.repositoryRoot);
    const files = tree.files(this.roots);
    const known = this.roots.every((root) => SCANNED_ROOTS.includes(root))
      ? files
      : [...files, ...tree.files(SCANNED_ROOTS)];
    const vocabulary = new Vocabulary(known);

    return new Lines(
      files.flatMap((file) =>
        file.tree.statements.flatMap((statement) =>
          this.statementViolations(file, statement, vocabulary),
        ),
      ),
    ).sorted();
  }

  private violation(
    file: SourceFile,
    owner: string,
    node: ts.ParameterDeclaration | ts.PropertySignature,
    vocabulary: Vocabulary,
  ): string[] {
    const how = new DependencySlot(node).absence();

    if (how === undefined || !vocabulary.isCollaborator(node.type)) {
      return [];
    }

    return [
      `${file.path}: ${owner} ${node.name.getText()} ${how}: ${node.type?.getText().replace(/\s+/g, " ")}`,
    ];
  }

  private fieldViolations(
    file: SourceFile,
    owner: string,
    members: readonly ts.TypeElement[],
    vocabulary: Vocabulary,
  ): string[] {
    return members.flatMap((member) =>
      ts.isPropertySignature(member)
        ? this.violation(file, owner, member, vocabulary)
        : [],
    );
  }

  private constructorViolations(
    file: SourceFile,
    owner: string,
    member: ts.ClassElement,
    vocabulary: Vocabulary,
  ): string[] {
    if (!ts.isConstructorDeclaration(member)) {
      return [];
    }

    return member.parameters.flatMap((parameter) => [
      ...this.violation(file, `${owner} constructor`, parameter, vocabulary),
      ...(parameter.type === undefined
        ? []
        : new TypeShape(parameter.type)
            .literals()
            .flatMap((literal) =>
              this.fieldViolations(
                file,
                `${owner} constructor ${parameter.name.getText()}`,
                literal.members,
                vocabulary,
              ),
            )),
    ]);
  }

  private portMethodViolations(
    file: SourceFile,
    owner: string,
    members: readonly ts.TypeElement[],
    vocabulary: Vocabulary,
  ): string[] {
    if (!new PortPath(file.path).isPort()) {
      return [];
    }

    return members.flatMap((member) => {
      const signature = ts.isMethodSignature(member)
        ? member
        : ts.isPropertySignature(member) &&
            member.type !== undefined &&
            ts.isFunctionTypeNode(member.type)
          ? member.type
          : undefined;

      return (signature?.parameters ?? []).flatMap((parameter) =>
        this.violation(
          file,
          `${owner}.${member.name?.getText()}`,
          parameter,
          vocabulary,
        ),
      );
    });
  }

  private statementViolations(
    file: SourceFile,
    statement: ts.Statement,
    vocabulary: Vocabulary,
  ): string[] {
    if (ts.isClassDeclaration(statement) && statement.name !== undefined) {
      const owner = statement.name.text;

      return statement.members.flatMap((member) =>
        this.constructorViolations(file, owner, member, vocabulary),
      );
    }

    if (ts.isInterfaceDeclaration(statement)) {
      const owner = statement.name.text;

      return [
        ...(vocabulary.bags.has(owner)
          ? this.fieldViolations(file, owner, statement.members, vocabulary)
          : []),
        ...this.portMethodViolations(
          file,
          owner,
          statement.members,
          vocabulary,
        ),
      ];
    }

    if (ts.isTypeAliasDeclaration(statement)) {
      const owner = statement.name.text;

      return new TypeShape(statement.type)
        .literals()
        .flatMap((literal) => [
          ...(vocabulary.bags.has(owner)
            ? this.fieldViolations(file, owner, literal.members, vocabulary)
            : []),
          ...this.portMethodViolations(
            file,
            owner,
            literal.members,
            vocabulary,
          ),
        ]);
    }

    return [];
  }
}
