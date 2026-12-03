import { posix } from "node:path";
import ts from "typescript";
import {
  APP,
  APPLICATION,
  CLI,
  DOMAIN,
  Lines,
  SENSOR_STRUCTURE,
  SourceTree,
  SyntaxNode,
} from "./source-tree.js";

const VALUE_OBJECT = ".value-object.ts";

export class ValueObjectsHoldNoPorts {
  constructor(
    private readonly repositoryRoot: string,
    private readonly roots: readonly string[] = [
      DOMAIN,
      APPLICATION,
      CLI,
      APP,
      SENSOR_STRUCTURE,
    ],
  ) {}

  violations(): string[] {
    const files = new SourceTree(this.repositoryRoot).files(this.roots);
    const trees = new Map(files.map((file) => [file.path, file.tree]));

    return new Lines(
      files
        .filter((file) => file.path.endsWith(VALUE_OBJECT))
        .flatMap((file) =>
          this.heldPorts(file.path, file.tree, trees).map(
            (held) => `${file.path}: ${held}`,
          ),
        ),
    ).sorted();
  }

  private heldPorts(
    path: string,
    tree: ts.SourceFile,
    trees: ReadonlyMap<string, ts.SourceFile>,
  ): string[] {
    const ports = this.portNames(path, tree, trees);
    const held: string[] = [];

    new SyntaxNode(tree).each((node) => {
      if (!ts.isClassDeclaration(node) || node.name === undefined) {
        return;
      }

      const owner = node.name.text;

      for (const member of node.members) {
        if (ts.isConstructorDeclaration(member)) {
          for (const parameter of member.parameters) {
            if (this.names(parameter.type, ports)) {
              held.push(`${owner}.${parameter.name.getText(tree)}`);
            }
          }
        }

        if (
          ts.isPropertyDeclaration(member) &&
          this.names(member.type, ports)
        ) {
          held.push(`${owner}.${member.name.getText(tree)}`);
        }
      }
    });

    return held;
  }

  private portNames(
    path: string,
    tree: ts.SourceFile,
    trees: ReadonlyMap<string, ts.SourceFile>,
  ): Set<string> {
    const ports = new Set<string>();

    for (const statement of tree.statements) {
      if (
        !ts.isImportDeclaration(statement) ||
        !ts.isStringLiteral(statement.moduleSpecifier) ||
        !/\.port\.js$/.test(statement.moduleSpecifier.text)
      ) {
        continue;
      }

      const target = trees.get(
        posix
          .normalize(
            posix.join(posix.dirname(path), statement.moduleSpecifier.text),
          )
          .replace(/\.js$/, ".ts"),
      );
      const bindings = statement.importClause?.namedBindings;

      if (target === undefined || bindings === undefined) {
        continue;
      }

      if (ts.isNamedImports(bindings)) {
        for (const element of bindings.elements) {
          const declared = (element.propertyName ?? element.name).text;

          if (this.declaresOperations(target, declared)) {
            ports.add(element.name.text);
          }
        }
      }
    }

    let grown = true;

    while (grown) {
      grown = false;

      for (const statement of tree.statements) {
        const declared =
          ts.isInterfaceDeclaration(statement) ||
          ts.isTypeAliasDeclaration(statement)
            ? statement.name.text
            : null;

        if (
          declared !== null &&
          !ports.has(declared) &&
          this.names(statement, ports)
        ) {
          ports.add(declared);
          grown = true;
        }
      }
    }

    return ports;
  }

  private declaresOperations(tree: ts.SourceFile, name: string): boolean {
    return tree.statements.some(
      (statement) =>
        ts.isInterfaceDeclaration(statement) &&
        statement.name.text === name &&
        statement.members.some((member) => ts.isMethodSignature(member)),
    );
  }

  private names(node: ts.Node | undefined, ports: Set<string>): boolean {
    if (node === undefined) {
      return false;
    }

    let found = false;

    new SyntaxNode(node).each((one) => {
      if (
        ts.isTypeReferenceNode(one) &&
        ts.isIdentifier(one.typeName) &&
        ports.has(one.typeName.text)
      ) {
        found = true;
      }
    });

    return found;
  }
}
