import ts from "typescript";
import {
  DependencySlot,
  TypeReference,
  TypeShape,
  Vocabulary,
} from "./collaborator-types.js";
import {
  Lines,
  SCANNED_ROOTS,
  type SourceFile,
  SourceTree,
} from "./source-tree.js";

const FACTORY = /^(build|create|make|open|show|mount)[A-Z]/;

type Builder = {
  file: SourceFile;
  owner: string;
  parameters: readonly ts.ParameterDeclaration[];
};

type Bag = {
  file: SourceFile;
  members: readonly ts.TypeElement[];
};

export class NoOptionalDependencies {
  constructor(
    private readonly repositoryRoot: string,
    private readonly roots: string[] = SCANNED_ROOTS,
  ) {}

  violations(): string[] {
    const files = new SourceTree(this.repositoryRoot).files(this.roots);
    const known = this.roots.every((root) => SCANNED_ROOTS.includes(root))
      ? files
      : [...files, ...new SourceTree(this.repositoryRoot).files(SCANNED_ROOTS)];
    const vocabulary = new Vocabulary(known);
    const bags = this.namedBags(files);

    return new Lines([
      ...new Set(
        files
          .flatMap((file) => this.buildersOf(file))
          .flatMap((builder) =>
            builder.parameters.flatMap((parameter) => {
              const own = this.parameterViolations(
                builder,
                parameter,
                vocabulary,
              );
              const optional =
                own.length === 0 &&
                new DependencySlot(parameter).absence() !== undefined;

              return [
                ...own,
                ...this.bagViolations(
                  builder,
                  parameter,
                  optional,
                  bags,
                  vocabulary,
                ),
              ];
            }),
          ),
      ),
    ]).sorted();
  }

  private flat(text: string): string {
    return text.replace(/\s+/g, " ");
  }

  private constructs(initializer: ts.Expression | undefined): boolean {
    return (
      initializer !== undefined &&
      (ts.isNewExpression(initializer) ||
        ts.isArrowFunction(initializer) ||
        ts.isFunctionExpression(initializer))
    );
  }

  private factoryName(node: ts.Node): string | undefined {
    if (ts.isFunctionDeclaration(node) && node.name !== undefined) {
      return node.name.text;
    }

    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.initializer !== undefined &&
      (ts.isArrowFunction(node.initializer) ||
        ts.isFunctionExpression(node.initializer))
    ) {
      return node.name.text;
    }

    return undefined;
  }

  private factories(file: SourceFile, statement: ts.Statement): Builder[] {
    const declarations = ts.isVariableStatement(statement)
      ? statement.declarationList.declarations
      : [statement];

    return declarations.flatMap((declaration) => {
      const name = this.factoryName(declaration);

      if (name === undefined || !FACTORY.test(name)) {
        return [];
      }

      const fn = ts.isVariableDeclaration(declaration)
        ? (declaration.initializer as ts.ArrowFunction)
        : (declaration as ts.FunctionDeclaration);

      return [{ file, owner: name, parameters: fn.parameters }];
    });
  }

  private constructors(file: SourceFile, statement: ts.Statement): Builder[] {
    if (!ts.isClassDeclaration(statement) || statement.name === undefined) {
      return [];
    }

    const owner = `${statement.name.text} constructor`;

    return statement.members.flatMap((member) =>
      ts.isConstructorDeclaration(member)
        ? [{ file, owner, parameters: member.parameters }]
        : [],
    );
  }

  private buildersOf(file: SourceFile): Builder[] {
    return file.tree.statements.flatMap((statement) => [
      ...this.constructors(file, statement),
      ...this.factories(file, statement),
    ]);
  }

  private namedBags(files: SourceFile[]): Map<string, Bag> {
    const bags = new Map<string, Bag>();

    for (const file of files) {
      for (const statement of file.tree.statements) {
        if (ts.isInterfaceDeclaration(statement)) {
          bags.set(statement.name.text, { file, members: statement.members });
        }

        if (ts.isTypeAliasDeclaration(statement)) {
          bags.set(statement.name.text, {
            file,
            members: new TypeShape(statement.type)
              .literals()
              .flatMap((literal) => [...literal.members]),
          });
        }
      }
    }

    return bags;
  }

  private fieldViolations(
    file: SourceFile,
    owner: string,
    members: readonly ts.TypeElement[],
    enclosingOptional: boolean,
    vocabulary: Vocabulary,
  ): string[] {
    return members.flatMap((member) => {
      if (!ts.isPropertySignature(member) || member.type === undefined) {
        return [];
      }

      const name = `${owner} ${member.name.getText()}`;
      const own = new DependencySlot(member).absence();
      const how =
        own ?? (enclosingOptional ? "sits in an optional bag" : undefined);
      const nested = new TypeShape(member.type)
        .literals()
        .flatMap((literal) =>
          this.fieldViolations(
            file,
            name,
            literal.members,
            how !== undefined,
            vocabulary,
          ),
        );

      return how !== undefined && vocabulary.isCollaborator(member.type)
        ? [
            `${file.path}: ${name} ${how}: ${this.flat(member.type.getText())}`,
            ...nested,
          ]
        : nested;
    });
  }

  private parameterViolations(
    builder: Builder,
    parameter: ts.ParameterDeclaration,
    vocabulary: Vocabulary,
  ): string[] {
    const how = new DependencySlot(parameter).absence();
    const name = `${builder.owner} ${parameter.name.getText()}`;

    if (
      how !== undefined &&
      (vocabulary.isCollaborator(parameter.type) ||
        this.constructs(parameter.initializer))
    ) {
      return [
        `${builder.file.path}: ${name} ${how}: ${this.flat(parameter.type?.getText() ?? parameter.initializer?.getText() ?? "")}`,
      ];
    }

    return [];
  }

  private bagViolations(
    builder: Builder,
    parameter: ts.ParameterDeclaration,
    optional: boolean,
    bags: Map<string, Bag>,
    vocabulary: Vocabulary,
  ): string[] {
    if (parameter.type === undefined) {
      return [];
    }

    const bare = new TypeShape(parameter.type).unwrapped();

    if (ts.isTypeReferenceNode(bare)) {
      const bag = bags.get(new TypeReference(bare).name());

      return bag === undefined
        ? []
        : this.fieldViolations(
            bag.file,
            new TypeReference(bare).name(),
            bag.members,
            optional,
            vocabulary,
          );
    }

    return new TypeShape(bare)
      .literals()
      .flatMap((literal) =>
        this.fieldViolations(
          builder.file,
          `${builder.owner} ${parameter.name.getText()}`,
          literal.members,
          optional,
          vocabulary,
        ),
      );
  }
}
