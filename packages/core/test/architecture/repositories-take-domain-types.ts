import ts from "typescript";
import {
  APPLICATION,
  DOMAIN,
  SCANNED_ROOTS,
  SENSOR_STRUCTURE,
  sorted,
  sourceFiles,
} from "./source-tree.js";

type TypeTest = (type: ts.TypeNode) => boolean;

function isStringish(type: ts.TypeNode): boolean {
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

function isStringReturn(type: ts.TypeNode): boolean {
  if (isStringish(type)) {
    return true;
  }

  return (
    ts.isTypeReferenceNode(type) &&
    ts.isIdentifier(type.typeName) &&
    type.typeName.text === "Promise" &&
    type.typeArguments?.length === 1 &&
    type.typeArguments[0] !== undefined &&
    isStringish(type.typeArguments[0])
  );
}

function isStringParameter(type: ts.TypeNode): boolean {
  return (
    type.kind === ts.SyntaxKind.StringKeyword ||
    (ts.isArrayTypeNode(type) &&
      type.elementType.kind === ts.SyntaxKind.StringKeyword)
  );
}

const CONTAINERS = new Set(["Promise", "Array", "ReadonlyArray"]);

function isUntyped(type: ts.TypeNode): boolean {
  if (
    type.kind === ts.SyntaxKind.UnknownKeyword ||
    type.kind === ts.SyntaxKind.AnyKeyword ||
    type.kind === ts.SyntaxKind.ObjectKeyword
  ) {
    return true;
  }

  if (ts.isUnionTypeNode(type) || ts.isIntersectionTypeNode(type)) {
    return type.types.some(isUntyped);
  }

  if (ts.isParenthesizedTypeNode(type) || ts.isTypeOperatorNode(type)) {
    return isUntyped(type.type);
  }

  if (ts.isArrayTypeNode(type)) {
    return isUntyped(type.elementType);
  }

  if (!ts.isTypeReferenceNode(type) || !ts.isIdentifier(type.typeName)) {
    return false;
  }

  const name = type.typeName.text;
  const inner =
    type.typeArguments?.length === 1 ? type.typeArguments[0] : undefined;

  return (
    name === "Record" ||
    (CONTAINERS.has(name) && inner !== undefined && isUntyped(inner))
  );
}

function typeText(type: ts.TypeNode): string {
  return type.getText().replace(/\s*\|\s*/g, " or ");
}

function signatureOf(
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

function methodViolations(
  repository: string,
  member: ts.TypeElement,
  takes: TypeTest,
  returns: TypeTest,
): string[] {
  const signature = signatureOf(member);

  if (signature === undefined) {
    return [];
  }

  const method = `${repository}.${member.name?.getText()}`;

  return [
    ...signature.parameters.flatMap((parameter) =>
      parameter.type !== undefined && takes(parameter.type)
        ? [
            `${method} takes ${parameter.name.getText()}: ${typeText(parameter.type)}`,
          ]
        : [],
    ),
    ...(signature.type !== undefined && returns(signature.type)
      ? [`${method} returns ${typeText(signature.type)}`]
      : []),
  ];
}

function repositoryViolations(
  repositoryRoot: string,
  roots: string[],
  takes: TypeTest,
  returns: TypeTest,
): string[] {
  return sorted(
    sourceFiles(repositoryRoot, roots).flatMap((file) =>
      file.tree.statements.flatMap((statement) =>
        ts.isInterfaceDeclaration(statement) &&
        statement.name.text.endsWith("Repository")
          ? statement.members.flatMap((member) =>
              methodViolations(statement.name.text, member, takes, returns).map(
                (detail) => `${file.path}: ${detail}`,
              ),
            )
          : [],
      ),
    ),
  );
}

export function repositoriesTakeDomainTypes(repositoryRoot: string): string[] {
  return repositoryViolations(
    repositoryRoot,
    [DOMAIN, APPLICATION],
    isStringParameter,
    isStringReturn,
  );
}

export function repositoriesTakeTypedValues(repositoryRoot: string): string[] {
  return repositoryViolations(
    repositoryRoot,
    [...SCANNED_ROOTS, SENSOR_STRUCTURE],
    isUntyped,
    isUntyped,
  );
}
