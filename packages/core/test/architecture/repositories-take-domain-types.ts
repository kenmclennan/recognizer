import ts from "typescript";
import { APPLICATION, DOMAIN, sorted, sourceFiles } from "./source-tree.js";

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

function isStringParameter(type: ts.TypeNode | undefined): boolean {
  return (
    type !== undefined &&
    (type.kind === ts.SyntaxKind.StringKeyword ||
      (ts.isArrayTypeNode(type) &&
        type.elementType.kind === ts.SyntaxKind.StringKeyword))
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
): string[] {
  const signature = signatureOf(member);

  if (signature === undefined) {
    return [];
  }

  const method = `${repository}.${member.name?.getText()}`;

  return [
    ...signature.parameters.flatMap((parameter) =>
      isStringParameter(parameter.type)
        ? [
            `${method} takes ${parameter.name.getText()}: ${parameter.type?.getText()}`,
          ]
        : [],
    ),
    ...(signature.type !== undefined && isStringReturn(signature.type)
      ? [`${method} returns ${typeText(signature.type)}`]
      : []),
  ];
}

export function repositoriesTakeDomainTypes(repositoryRoot: string): string[] {
  return sorted(
    sourceFiles(repositoryRoot, [DOMAIN, APPLICATION]).flatMap((file) =>
      file.tree.statements.flatMap((statement) =>
        ts.isInterfaceDeclaration(statement) &&
        statement.name.text.endsWith("Repository")
          ? statement.members.flatMap((member) =>
              methodViolations(statement.name.text, member).map(
                (detail) => `${file.path}: ${detail}`,
              ),
            )
          : [],
      ),
    ),
  );
}
