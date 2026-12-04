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
  TreePath,
} from "./source-tree.js";

const ROOTS = [DOMAIN, APPLICATION, CLI, APP, SENSOR_STRUCTURE];

export class OnlyUseCasesDiscoverPlugins {
  constructor(private readonly repositoryRoot: string) {}

  violations(): string[] {
    return new Lines(
      new SourceTree(this.repositoryRoot)
        .files(ROOTS)
        .filter((file) => !new TreePath(file.path).isUnder(APPLICATION))
        .flatMap((file) => {
          const lines: string[] = [];

          new SyntaxNode(file.tree).each((node) => {
            if (this.discoversRegisteredPlugins(node)) {
              lines.push(`${file.path}: RegisteredPluginSet.discover`);
            }
          });

          return lines;
        }),
    ).sorted();
  }

  private discoversRegisteredPlugins(node: ts.Node): boolean {
    if (
      !ts.isCallExpression(node) ||
      !ts.isPropertyAccessExpression(node.expression) ||
      node.expression.name.text !== "discover"
    ) {
      return false;
    }

    let receiver: ts.Expression = node.expression.expression;

    while (ts.isParenthesizedExpression(receiver)) {
      receiver = receiver.expression;
    }

    return (
      ts.isNewExpression(receiver) &&
      ts.isIdentifier(receiver.expression) &&
      receiver.expression.text === "RegisteredPluginSet"
    );
  }
}
