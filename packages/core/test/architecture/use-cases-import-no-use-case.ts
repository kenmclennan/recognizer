import { posix } from "node:path";
import ts from "typescript";
import {
  APPLICATION,
  Lines,
  SourceTree,
  SyntaxNode,
  TreePath,
} from "./source-tree.js";

const NOT_USE_CASES = ["ports", "internal", "shared", "services"];

export class UseCasesImportNoUseCase {
  constructor(private readonly repositoryRoot: string) {}

  violations(): string[] {
    const files = new SourceTree(this.repositoryRoot).files([APPLICATION]);
    const known = new Set(files.map((file) => file.path));

    return new Lines(
      files
        .filter((file) => this.isUseCaseModule(file.path))
        .flatMap((file) =>
          this.specifiers(file.tree).flatMap((specifier) => {
            const target = this.resolved(file.path, specifier, known);

            return target !== undefined &&
              target !== file.path &&
              this.isUseCaseModule(target) &&
              !this.isOwnPort(file.path, target)
              ? [`${file.path}: imports ${target}`]
              : [];
          }),
        ),
    ).sorted();
  }

  private isUseCaseModule(path: string): boolean {
    if (!new TreePath(path).isUnder(APPLICATION)) {
      return false;
    }

    const folders = path
      .slice(APPLICATION.length + 1)
      .split("/")
      .slice(0, -1);

    return (
      folders.length > 0 &&
      !folders.some((folder) => NOT_USE_CASES.includes(folder))
    );
  }

  private specifiers(tree: ts.SourceFile): string[] {
    const found: string[] = [];

    new SyntaxNode(tree).each((node) => {
      if (
        (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
        node.moduleSpecifier !== undefined &&
        ts.isStringLiteral(node.moduleSpecifier)
      ) {
        found.push(node.moduleSpecifier.text);
      }

      if (
        ts.isCallExpression(node) &&
        node.expression.kind === ts.SyntaxKind.ImportKeyword &&
        node.arguments[0] !== undefined &&
        ts.isStringLiteralLike(node.arguments[0])
      ) {
        found.push(node.arguments[0].text);
      }

      if (
        ts.isImportTypeNode(node) &&
        ts.isLiteralTypeNode(node.argument) &&
        ts.isStringLiteral(node.argument.literal)
      ) {
        found.push(node.argument.literal.text);
      }
    });

    return found;
  }

  private resolved(
    from: string,
    specifier: string,
    known: Set<string>,
  ): string | undefined {
    if (!specifier.startsWith(".")) {
      return undefined;
    }

    const target = posix.normalize(posix.join(posix.dirname(from), specifier));
    const candidates = target.endsWith(".js")
      ? [`${target.slice(0, -3)}.ts`]
      : [target, `${target}.ts`, `${target}/index.ts`];

    return candidates.find((candidate) => known.has(candidate));
  }

  private isOwnPort(from: string, target: string): boolean {
    return (
      from.endsWith(".use-case.ts") &&
      target.endsWith(".port.ts") &&
      posix.dirname(from) === posix.dirname(target)
    );
  }
}
