import ts from "typescript";
import { RealTree } from "./fixture-tree.js";
import {
  APP,
  CLI,
  Lines,
  SENSOR_STRUCTURE,
  type SourceFile,
  SourceTree,
  SyntaxNode,
} from "./source-tree.js";

const CORE = "packages/core/src";

const BUILT_ROLES = ["UseCase", "Service"];

export class UseCasesAndServicesBuiltInOneRoot {
  constructor(
    private readonly repositoryRoot: string,
    private readonly roots: string[] = [CORE, CLI, APP],
  ) {}

  violations(): string[] {
    const classes = this.builtClasses(
      new SourceTree(this.repositoryRoot).files([
        CORE,
        CLI,
        APP,
        SENSOR_STRUCTURE,
      ]),
    );
    const rootPrefixes = this.compositionRoots();

    return new Lines(
      new SourceTree(this.repositoryRoot).files(this.roots).flatMap((file) => {
        const lines: string[] = [];

        new SyntaxNode(file.tree).each((node) => {
          if (
            ts.isNewExpression(node) &&
            ts.isIdentifier(node.expression) &&
            classes.has(node.expression.text)
          ) {
            lines.push(`${file.path}: new ${node.expression.text}`);
          }
        });

        return lines.filter(
          (line) => !rootPrefixes.some((prefix) => line.startsWith(prefix)),
        );
      }),
    ).sorted();
  }

  private compositionRoots(): string[] {
    return new RealTree()
      .baseline("one-composition-root")
      .exclusions.map(({ prefix }) => prefix);
  }

  private builtClasses(files: SourceFile[]): Set<string> {
    const names = new Set<string>();

    for (const file of files) {
      new SyntaxNode(file.tree).each((node) => {
        const name = ts.isClassDeclaration(node) ? node.name?.text : undefined;

        if (name && BUILT_ROLES.some((role) => name.endsWith(role))) {
          names.add(name);
        }
      });
    }

    return names;
  }
}
