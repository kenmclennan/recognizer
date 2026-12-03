import ts from "typescript";
import {
  SCANNED_ROOTS,
  type SourceFile,
  sorted,
  sourceFiles,
} from "./source-tree.js";

const COLLABORATOR_SUFFIXES = ["Port", "Repository", "Service", "Adapter"];

const BAG_SUFFIXES = ["Ports", "Input", "Request"];

export type Vocabulary = {
  collaborators: Set<string>;
  bags: Set<string>;
};

function isPortFile(path: string): boolean {
  return (
    path.endsWith(".port.ts") ||
    path.endsWith("-port.ts") ||
    path.endsWith(".repository.ts")
  );
}

export function unwrapped(type: ts.TypeNode): ts.TypeNode {
  return ts.isParenthesizedTypeNode(type) ? unwrapped(type.type) : type;
}

function isAbsent(type: ts.TypeNode): boolean {
  return (
    type.kind === ts.SyntaxKind.UndefinedKeyword ||
    (ts.isLiteralTypeNode(type) &&
      type.literal.kind === ts.SyntaxKind.NullKeyword)
  );
}

export function referenceName(type: ts.TypeReferenceNode): string {
  return ts.isIdentifier(type.typeName)
    ? type.typeName.text
    : type.typeName.right.text;
}

export function isCollaborator(
  type: ts.TypeNode | undefined,
  vocabulary: Vocabulary,
): boolean {
  if (type === undefined) {
    return false;
  }

  const bare = unwrapped(type);

  if (ts.isFunctionTypeNode(bare)) {
    return true;
  }

  if (ts.isUnionTypeNode(bare)) {
    return bare.types.some(
      (member) => !isAbsent(member) && isCollaborator(member, vocabulary),
    );
  }

  if (!ts.isTypeReferenceNode(bare)) {
    return false;
  }

  const name = referenceName(bare);

  return (
    vocabulary.collaborators.has(name) ||
    COLLABORATOR_SUFFIXES.some(
      (suffix) => name.endsWith(suffix) && name !== suffix,
    )
  );
}

function allowsAbsent(type: ts.TypeNode | undefined): boolean {
  if (type === undefined) {
    return false;
  }

  const bare = unwrapped(type);

  return (
    ts.isUnionTypeNode(bare) &&
    bare.types.some((member) => member.kind === ts.SyntaxKind.UndefinedKeyword)
  );
}

export function absence(
  node: ts.ParameterDeclaration | ts.PropertySignature,
): string | undefined {
  if (ts.isParameter(node) && node.initializer !== undefined) {
    return "has a default";
  }

  if (node.questionToken !== undefined || allowsAbsent(node.type)) {
    return "is optional";
  }

  return undefined;
}

function violation(
  file: SourceFile,
  owner: string,
  node: ts.ParameterDeclaration | ts.PropertySignature,
  vocabulary: Vocabulary,
): string[] {
  const how = absence(node);

  if (how === undefined || !isCollaborator(node.type, vocabulary)) {
    return [];
  }

  return [
    `${file.path}: ${owner} ${node.name.getText()} ${how}: ${node.type?.getText().replace(/\s+/g, " ")}`,
  ];
}

export function typeLiterals(type: ts.TypeNode): ts.TypeLiteralNode[] {
  const bare = unwrapped(type);

  if (ts.isTypeLiteralNode(bare)) {
    return [bare];
  }

  if (ts.isIntersectionTypeNode(bare)) {
    return bare.types.flatMap(typeLiterals);
  }

  return [];
}

function fieldViolations(
  file: SourceFile,
  owner: string,
  members: readonly ts.TypeElement[],
  vocabulary: Vocabulary,
): string[] {
  return members.flatMap((member) =>
    ts.isPropertySignature(member)
      ? violation(file, owner, member, vocabulary)
      : [],
  );
}

function constructorViolations(
  file: SourceFile,
  owner: string,
  member: ts.ClassElement,
  vocabulary: Vocabulary,
): string[] {
  if (!ts.isConstructorDeclaration(member)) {
    return [];
  }

  return member.parameters.flatMap((parameter) => [
    ...violation(file, `${owner} constructor`, parameter, vocabulary),
    ...(parameter.type === undefined
      ? []
      : typeLiterals(parameter.type).flatMap((literal) =>
          fieldViolations(
            file,
            `${owner} constructor ${parameter.name.getText()}`,
            literal.members,
            vocabulary,
          ),
        )),
  ]);
}

function portMethodViolations(
  file: SourceFile,
  owner: string,
  members: readonly ts.TypeElement[],
  vocabulary: Vocabulary,
): string[] {
  if (!isPortFile(file.path)) {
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
      violation(
        file,
        `${owner}.${member.name?.getText()}`,
        parameter,
        vocabulary,
      ),
    );
  });
}

function statementViolations(
  file: SourceFile,
  statement: ts.Statement,
  vocabulary: Vocabulary,
): string[] {
  if (ts.isClassDeclaration(statement) && statement.name !== undefined) {
    const owner = statement.name.text;

    return statement.members.flatMap((member) =>
      constructorViolations(file, owner, member, vocabulary),
    );
  }

  if (ts.isInterfaceDeclaration(statement)) {
    const owner = statement.name.text;

    return [
      ...(vocabulary.bags.has(owner)
        ? fieldViolations(file, owner, statement.members, vocabulary)
        : []),
      ...portMethodViolations(file, owner, statement.members, vocabulary),
    ];
  }

  if (ts.isTypeAliasDeclaration(statement)) {
    const owner = statement.name.text;

    return typeLiterals(statement.type).flatMap((literal) => [
      ...(vocabulary.bags.has(owner)
        ? fieldViolations(file, owner, literal.members, vocabulary)
        : []),
      ...portMethodViolations(file, owner, literal.members, vocabulary),
    ]);
  }

  return [];
}

function constructorTypeNames(file: SourceFile): string[] {
  return file.tree.statements.flatMap((statement) =>
    ts.isClassDeclaration(statement)
      ? statement.members.flatMap((member) =>
          ts.isConstructorDeclaration(member)
            ? member.parameters.flatMap((parameter) =>
                parameter.type !== undefined &&
                ts.isTypeReferenceNode(parameter.type)
                  ? [referenceName(parameter.type)]
                  : [],
              )
            : [],
        )
      : [],
  );
}

function hasBehaviour(members: readonly ts.TypeElement[]): boolean {
  return members.some(
    (member) =>
      ts.isMethodSignature(member) ||
      ts.isCallSignatureDeclaration(member) ||
      (ts.isPropertySignature(member) &&
        member.type !== undefined &&
        ts.isFunctionTypeNode(unwrapped(member.type))),
  );
}

function declaresCollaborator(file: SourceFile, statement: ts.Statement) {
  if (ts.isInterfaceDeclaration(statement)) {
    return isPortFile(file.path) && hasBehaviour(statement.members);
  }

  if (!ts.isTypeAliasDeclaration(statement)) {
    return false;
  }

  if (ts.isFunctionTypeNode(unwrapped(statement.type))) {
    return true;
  }

  return (
    isPortFile(file.path) &&
    typeLiterals(statement.type).some((literal) =>
      hasBehaviour(literal.members),
    )
  );
}

function collaboratorNames(file: SourceFile): string[] {
  return file.tree.statements.flatMap((statement) =>
    (ts.isInterfaceDeclaration(statement) ||
      ts.isTypeAliasDeclaration(statement)) &&
    declaresCollaborator(file, statement)
      ? [statement.name.text]
      : [],
  );
}

function bagNames(file: SourceFile): string[] {
  return file.tree.statements.flatMap((statement) =>
    (ts.isInterfaceDeclaration(statement) ||
      ts.isTypeAliasDeclaration(statement)) &&
    BAG_SUFFIXES.some((suffix) => statement.name.text.endsWith(suffix))
      ? [statement.name.text]
      : [],
  );
}

export function vocabularyOf(files: SourceFile[]): Vocabulary {
  return {
    collaborators: new Set(files.flatMap(collaboratorNames)),
    bags: new Set([
      ...files.flatMap(bagNames),
      ...files.flatMap(constructorTypeNames),
    ]),
  };
}

export function noOptionalCollaborators(
  repositoryRoot: string,
  roots: string[] = SCANNED_ROOTS,
): string[] {
  const files = sourceFiles(repositoryRoot, roots);
  const known = roots.every((root) => SCANNED_ROOTS.includes(root))
    ? files
    : [...files, ...sourceFiles(repositoryRoot, SCANNED_ROOTS)];
  const vocabulary = vocabularyOf(known);

  return sorted(
    files.flatMap((file) =>
      file.tree.statements.flatMap((statement) =>
        statementViolations(file, statement, vocabulary),
      ),
    ),
  );
}
