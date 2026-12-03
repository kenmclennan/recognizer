import ts from "typescript";
import {
  APP,
  CLI,
  Lines,
  SENSOR_STRUCTURE,
  type SourceFile,
  SourceTree,
  SyntaxNode,
  TreePath,
} from "./source-tree.js";

const CORE = "packages/core/src";

const ROOTS = [CORE, CLI, APP, SENSOR_STRUCTURE];

export class AdaptersBuildNoUseCases {
  constructor(private readonly repositoryRoot: string) {}

  violations(): string[] {
    const files = new SourceTree(this.repositoryRoot).files(ROOTS);
    const declared = this.useCases(files);

    return new Lines(
      files
        .filter((file) => this.isAdapterSide(file.path))
        .flatMap((file) => {
          const lines: string[] = [];

          new SyntaxNode(file.tree).each((node) => {
            if (
              ts.isNewExpression(node) &&
              ts.isIdentifier(node.expression) &&
              declared.has(node.expression.text)
            ) {
              lines.push(`${file.path}: new ${node.expression.text}`);
            }
          });

          return lines;
        }),
    ).sorted();
  }

  private useCases(files: SourceFile[]): Set<string> {
    const names = new Set<string>();

    for (const file of files) {
      new SyntaxNode(file.tree).each((node) => {
        const name = ts.isClassDeclaration(node) ? node.name?.text : undefined;

        if (name?.endsWith("UseCase")) {
          names.add(name);
        }
      });
    }

    return names;
  }

  private isAdapterSide(path: string): boolean {
    return path.includes("/adapters/") || new TreePath(path).isUnder(APP);
  }
}
