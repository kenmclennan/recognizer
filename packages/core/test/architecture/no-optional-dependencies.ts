import ts from "typescript";
import {
  absence,
  isCollaborator,
  referenceName,
  typeLiterals,
  unwrapped,
  type Vocabulary,
  vocabularyOf,
} from "./no-optional-collaborators.js";
import {
  SCANNED_ROOTS,
  type SourceFile,
  sorted,
  sourceFiles,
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

function flat(text: string): string {
  return text.replace(/\s+/g, " ");
}

function constructs(initializer: ts.Expression | undefined): boolean {
  return (
    initializer !== undefined &&
    (ts.isNewExpression(initializer) ||
      ts.isArrowFunction(initializer) ||
      ts.isFunctionExpression(initializer))
  );
}

function factoryName(node: ts.Node): string | undefined {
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

function factories(file: SourceFile, statement: ts.Statement): Builder[] {
  const declarations = ts.isVariableStatement(statement)
    ? statement.declarationList.declarations
    : [statement];

  return declarations.flatMap((declaration) => {
    const name = factoryName(declaration);

    if (name === undefined || !FACTORY.test(name)) {
      return [];
    }

    const fn = ts.isVariableDeclaration(declaration)
      ? (declaration.initializer as ts.ArrowFunction)
      : (declaration as ts.FunctionDeclaration);

    return [{ file, owner: name, parameters: fn.parameters }];
  });
}

function constructors(file: SourceFile, statement: ts.Statement): Builder[] {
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

function buildersOf(file: SourceFile): Builder[] {
  return file.tree.statements.flatMap((statement) => [
    ...constructors(file, statement),
    ...factories(file, statement),
  ]);
}

function namedBags(files: SourceFile[]): Map<string, Bag> {
  const bags = new Map<string, Bag>();

  for (const file of files) {
    for (const statement of file.tree.statements) {
      if (ts.isInterfaceDeclaration(statement)) {
        bags.set(statement.name.text, { file, members: statement.members });
      }

      if (ts.isTypeAliasDeclaration(statement)) {
        bags.set(statement.name.text, {
          file,
          members: typeLiterals(statement.type).flatMap((literal) => [
            ...literal.members,
          ]),
        });
      }
    }
  }

  return bags;
}

function fieldViolations(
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
    const own = absence(member);
    const how =
      own ?? (enclosingOptional ? "sits in an optional bag" : undefined);
    const nested = typeLiterals(member.type).flatMap((literal) =>
      fieldViolations(
        file,
        name,
        literal.members,
        how !== undefined,
        vocabulary,
      ),
    );

    return how !== undefined && isCollaborator(member.type, vocabulary)
      ? [
          `${file.path}: ${name} ${how}: ${flat(member.type.getText())}`,
          ...nested,
        ]
      : nested;
  });
}

function parameterViolations(
  builder: Builder,
  parameter: ts.ParameterDeclaration,
  vocabulary: Vocabulary,
): string[] {
  const how = absence(parameter);
  const name = `${builder.owner} ${parameter.name.getText()}`;

  if (
    how !== undefined &&
    (isCollaborator(parameter.type, vocabulary) ||
      constructs(parameter.initializer))
  ) {
    return [
      `${builder.file.path}: ${name} ${how}: ${flat(parameter.type?.getText() ?? parameter.initializer?.getText() ?? "")}`,
    ];
  }

  return [];
}

function bagViolations(
  builder: Builder,
  parameter: ts.ParameterDeclaration,
  optional: boolean,
  bags: Map<string, Bag>,
  vocabulary: Vocabulary,
): string[] {
  if (parameter.type === undefined) {
    return [];
  }

  const bare = unwrapped(parameter.type);

  if (ts.isTypeReferenceNode(bare)) {
    const bag = bags.get(referenceName(bare));

    return bag === undefined
      ? []
      : fieldViolations(
          bag.file,
          referenceName(bare),
          bag.members,
          optional,
          vocabulary,
        );
  }

  return typeLiterals(bare).flatMap((literal) =>
    fieldViolations(
      builder.file,
      `${builder.owner} ${parameter.name.getText()}`,
      literal.members,
      optional,
      vocabulary,
    ),
  );
}

export function noOptionalDependencies(
  repositoryRoot: string,
  roots: string[] = SCANNED_ROOTS,
): string[] {
  const files = sourceFiles(repositoryRoot, roots);
  const known = roots.every((root) => SCANNED_ROOTS.includes(root))
    ? files
    : [...files, ...sourceFiles(repositoryRoot, SCANNED_ROOTS)];
  const vocabulary = vocabularyOf(known);
  const bags = namedBags(files);

  return sorted([
    ...new Set(
      files.flatMap(buildersOf).flatMap((builder) =>
        builder.parameters.flatMap((parameter) => {
          const own = parameterViolations(builder, parameter, vocabulary);
          const optional = own.length === 0 && absence(parameter) !== undefined;

          return [
            ...own,
            ...bagViolations(builder, parameter, optional, bags, vocabulary),
          ];
        }),
      ),
    ),
  ]);
}
