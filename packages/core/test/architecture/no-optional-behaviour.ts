import { posix } from "node:path";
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

type Owner = {
  file: SourceFile;
  name: string;
  parameters: readonly ts.ParameterDeclaration[];
};

type Shape = {
  file: SourceFile;
  members: readonly ts.TypeElement[];
  behaviour: boolean;
};

type Scope = {
  vocabulary: Vocabulary;
  shapes: Map<string, Shape[]>;
};

export class NoOptionalBehaviour {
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
    const scope = {
      vocabulary: new Vocabulary(known),
      shapes: this.shapesOf(known),
    };

    return new Lines([
      ...new Set(
        files
          .flatMap((file) => this.ownersOf(file))
          .flatMap((owner) =>
            owner.parameters.flatMap((parameter) => {
              const own = this.parameterViolations(owner, parameter, scope);
              const optional =
                own.length === 0 &&
                new DependencySlot(parameter).absence() !== undefined;

              return [
                ...own,
                ...this.bagViolations(owner, parameter, optional, scope),
              ];
            }),
          ),
      ),
    ]).sorted();
  }

  private flat(text: string): string {
    return text.replace(/\s+/g, " ");
  }

  private isFunctionLike(
    node: ts.Node | undefined,
  ): node is ts.ArrowFunction | ts.FunctionExpression {
    return (
      node !== undefined &&
      (ts.isArrowFunction(node) || ts.isFunctionExpression(node))
    );
  }

  private functionsOf(file: SourceFile, statement: ts.Statement): Owner[] {
    if (ts.isFunctionDeclaration(statement) && statement.name !== undefined) {
      return [
        { file, name: statement.name.text, parameters: statement.parameters },
      ];
    }

    if (!ts.isVariableStatement(statement)) {
      return [];
    }

    return statement.declarationList.declarations.flatMap((declaration) =>
      ts.isIdentifier(declaration.name) &&
      this.isFunctionLike(declaration.initializer)
        ? [
            {
              file,
              name: declaration.name.text,
              parameters: declaration.initializer.parameters,
            },
          ]
        : [],
    );
  }

  private constructorsOf(file: SourceFile, statement: ts.Statement): Owner[] {
    if (!ts.isClassDeclaration(statement) || statement.name === undefined) {
      return [];
    }

    const name = `${statement.name.text} constructor`;

    return statement.members.flatMap((member) =>
      ts.isConstructorDeclaration(member)
        ? [{ file, name, parameters: member.parameters }]
        : [],
    );
  }

  private ownersOf(file: SourceFile): Owner[] {
    return file.tree.statements.flatMap((statement) => [
      ...this.constructorsOf(file, statement),
      ...this.functionsOf(file, statement),
    ]);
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

  private shapeOf(file: SourceFile, statement: ts.Statement): Shape[] {
    if (ts.isInterfaceDeclaration(statement)) {
      return [
        {
          file,
          members: statement.members,
          behaviour: this.hasBehaviour(statement.members),
        },
      ];
    }

    if (!ts.isTypeAliasDeclaration(statement)) {
      return [];
    }

    const shape = new TypeShape(statement.type);
    const members = shape.literals().flatMap((literal) => [...literal.members]);

    return [
      {
        file,
        members,
        behaviour:
          ts.isFunctionTypeNode(shape.unwrapped()) ||
          this.hasBehaviour(members),
      },
    ];
  }

  private shapesOf(files: SourceFile[]): Map<string, Shape[]> {
    const shapes = new Map<string, Shape[]>();

    for (const file of files) {
      for (const statement of file.tree.statements) {
        if (
          ts.isInterfaceDeclaration(statement) ||
          ts.isTypeAliasDeclaration(statement)
        ) {
          const name = statement.name.text;

          shapes.set(name, [
            ...(shapes.get(name) ?? []),
            ...this.shapeOf(file, statement),
          ]);
        }
      }
    }

    return shapes;
  }

  private importedFrom(file: SourceFile, name: string): string | undefined {
    for (const statement of file.tree.statements) {
      if (
        !ts.isImportDeclaration(statement) ||
        !ts.isStringLiteral(statement.moduleSpecifier) ||
        !statement.moduleSpecifier.text.startsWith(".")
      ) {
        continue;
      }

      const bindings = statement.importClause?.namedBindings;

      if (
        bindings !== undefined &&
        ts.isNamedImports(bindings) &&
        bindings.elements.some((element) => element.name.text === name)
      ) {
        return posix
          .join(posix.dirname(file.path), statement.moduleSpecifier.text)
          .replace(/\.js$/, ".ts");
      }
    }

    return undefined;
  }

  private resolved(
    reference: ts.TypeReferenceNode,
    scope: Scope,
  ): Shape | undefined {
    const name = new TypeReference(reference).name();
    const candidates = scope.shapes.get(name) ?? [];
    const path = reference.getSourceFile().fileName;
    const local = candidates.find((shape) => shape.file.path === path);

    if (local !== undefined) {
      return local;
    }

    const from = this.importedFrom(
      { path, tree: reference.getSourceFile() },
      name,
    );
    const imported = candidates.find((shape) => shape.file.path === from);

    if (imported !== undefined) {
      return imported;
    }

    return candidates.length === 1 ? candidates[0] : undefined;
  }

  private behaves(type: ts.TypeNode | undefined, scope: Scope): boolean {
    if (type === undefined) {
      return false;
    }

    const bare = new TypeShape(type).unwrapped();

    if (ts.isFunctionTypeNode(bare)) {
      return true;
    }

    if (ts.isTypeLiteralNode(bare)) {
      return this.hasBehaviour(bare.members);
    }

    if (ts.isUnionTypeNode(bare) || ts.isIntersectionTypeNode(bare)) {
      return bare.types.some(
        (member) =>
          !new TypeShape(member).isAbsent() && this.behaves(member, scope),
      );
    }

    if (!ts.isTypeReferenceNode(bare)) {
      return false;
    }

    return (
      scope.vocabulary.isCollaborator(bare) ||
      this.resolved(bare, scope)?.behaviour === true
    );
  }

  private memberAbsence(member: ts.TypeElement): string | undefined {
    if (ts.isPropertySignature(member)) {
      return new DependencySlot(member).absence();
    }

    return ts.isMethodSignature(member) && member.questionToken !== undefined
      ? "is optional"
      : undefined;
  }

  private memberType(member: ts.TypeElement): string {
    if (ts.isMethodSignature(member)) {
      return this.flat(member.getText().replace(/;$/, ""));
    }

    return ts.isPropertySignature(member) && member.type !== undefined
      ? this.flat(member.type.getText())
      : "";
  }

  private fieldViolations(
    file: SourceFile,
    owner: string,
    members: readonly ts.TypeElement[],
    enclosingOptional: boolean,
    scope: Scope,
  ): string[] {
    return members.flatMap((member) => {
      if (!ts.isPropertySignature(member) && !ts.isMethodSignature(member)) {
        return [];
      }

      const name = `${owner} ${member.name.getText()}`;
      const how =
        this.memberAbsence(member) ??
        (enclosingOptional ? "sits in an optional bag" : undefined);
      const behaviour =
        ts.isMethodSignature(member) || this.behaves(member.type, scope);
      const nested =
        ts.isPropertySignature(member) && member.type !== undefined
          ? new TypeShape(member.type)
              .literals()
              .flatMap((literal) =>
                this.fieldViolations(
                  file,
                  name,
                  literal.members,
                  how !== undefined,
                  scope,
                ),
              )
          : [];

      return how !== undefined && behaviour
        ? [
            `${file.path}: ${name} ${how}: ${this.memberType(member)}`,
            ...nested,
          ]
        : nested;
    });
  }

  private constructs(parameter: ts.ParameterDeclaration): boolean {
    const initializer = parameter.initializer;

    return (
      parameter.type === undefined &&
      initializer !== undefined &&
      (ts.isNewExpression(initializer) || this.isFunctionLike(initializer))
    );
  }

  private parameterViolations(
    owner: Owner,
    parameter: ts.ParameterDeclaration,
    scope: Scope,
  ): string[] {
    const how = new DependencySlot(parameter).absence();

    if (
      how === undefined ||
      !(this.behaves(parameter.type, scope) || this.constructs(parameter))
    ) {
      return [];
    }

    return [
      `${owner.file.path}: ${owner.name} ${parameter.name.getText()} ${how}: ${this.flat(parameter.type?.getText() ?? parameter.initializer?.getText() ?? "")}`,
    ];
  }

  private bagViolations(
    owner: Owner,
    parameter: ts.ParameterDeclaration,
    optional: boolean,
    scope: Scope,
  ): string[] {
    if (parameter.type === undefined) {
      return [];
    }

    const bare = new TypeShape(parameter.type).unwrapped();
    const references = ts.isUnionTypeNode(bare) ? bare.types : [bare];

    return references.flatMap((reference) => {
      if (ts.isTypeReferenceNode(reference)) {
        const shape = this.resolved(reference, scope);

        return shape === undefined
          ? []
          : this.fieldViolations(
              shape.file,
              new TypeReference(reference).name(),
              shape.members,
              optional,
              scope,
            );
      }

      return new TypeShape(reference)
        .literals()
        .flatMap((literal) =>
          this.fieldViolations(
            owner.file,
            `${owner.name} ${parameter.name.getText()}`,
            literal.members,
            optional,
            scope,
          ),
        );
    });
  }
}
