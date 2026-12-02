import ts from "typescript";
import {
  DOMAIN,
  eachNode,
  hasModifier,
  sorted,
  sourceFiles,
} from "./source-tree.js";

const ID_NAMES = ["root", "commit", "sensor", "path"];

function isReadonly(node: ts.Node): boolean {
  return hasModifier(node, ts.SyntaxKind.ReadonlyKeyword);
}

function nameOf(node: ts.Node | undefined): string | undefined {
  if (node === undefined) {
    return undefined;
  }

  const name = (node as { name?: ts.Node }).name;

  return name === undefined ? undefined : name.getText();
}

function ownerOf(member: ts.Node): string {
  return nameOf(member.parent) ?? "default";
}

function mutableFields(node: ts.Node): string[] {
  if (ts.isPropertyDeclaration(node) && !isReadonly(node)) {
    return [`${ownerOf(node)}.${node.name.getText()} is not readonly`];
  }

  if (ts.isPropertySignature(node) && !isReadonly(node)) {
    const parent = node.parent;

    if (ts.isInterfaceDeclaration(parent)) {
      return [`${parent.name.text}.${node.name.getText()} is not readonly`];
    }

    if (
      ts.isTypeLiteralNode(parent) &&
      ts.isTypeAliasDeclaration(parent.parent) &&
      parent.parent.type === parent
    ) {
      return [
        `${parent.parent.name.text}.${node.name.getText()} is not readonly`,
      ];
    }
  }

  return [];
}

function functionName(fn: ts.Node): string {
  if (ts.isConstructorDeclaration(fn)) {
    return "constructor";
  }

  const own = nameOf(fn);

  if (own !== undefined) {
    return own;
  }

  return nameOf(fn.parent) ?? "anonymous";
}

function rawStringIds(node: ts.Node): string[] {
  if (
    ts.isParameter(node) &&
    ts.isIdentifier(node.name) &&
    ID_NAMES.includes(node.name.text) &&
    node.type?.kind === ts.SyntaxKind.StringKeyword
  ) {
    return [`${functionName(node.parent)}(${node.name.text}: string)`];
  }

  return [];
}

export function domainFieldsAndIds(repositoryRoot: string): string[] {
  return sorted(
    sourceFiles(repositoryRoot, [DOMAIN]).flatMap((file) => {
      const lines: string[] = [];

      eachNode(file.tree, (node) => {
        for (const detail of [...mutableFields(node), ...rawStringIds(node)]) {
          lines.push(`${file.path}: ${detail}`);
        }
      });

      return lines;
    }),
  );
}
