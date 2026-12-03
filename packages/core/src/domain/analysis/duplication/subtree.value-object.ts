import type { SyntaxNode } from "./syntax.port.js";

export class Subtree {
  constructor(readonly node: SyntaxNode) {}

  children(): SyntaxNode[] {
    return this.node.children.filter(
      (child): child is SyntaxNode => child !== null,
    );
  }

  namedChildren(): SyntaxNode[] {
    return this.node.namedChildren.filter(
      (child): child is SyntaxNode => child !== null,
    );
  }

  field(name: string | null): SyntaxNode | null {
    return name === null ? null : this.node.childForFieldName(name);
  }

  lines(): number {
    return this.node.endPosition.row - this.node.startPosition.row + 1;
  }

  size(): number {
    let count = 0;
    const stack: SyntaxNode[] = [this.node];

    for (let node = stack.pop(); node !== undefined; node = stack.pop()) {
      count += 1;
      stack.push(...new Subtree(node).children());
    }

    return count;
  }
}
