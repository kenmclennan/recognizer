import { Subtree } from "./subtree.value-object.js";
import type { SyntaxNode } from "./syntax.port.js";
import type { Vocabulary } from "./vocabulary.value-object.js";

export type Normalised = readonly [string, readonly Normalised[]];

class Frame {
  private done: Normalised[] = [];
  private readonly remaining: Iterator<SyntaxNode>;

  constructor(readonly node: SyntaxNode) {
    this.remaining = new Subtree(node).children()[Symbol.iterator]();
  }

  next(): SyntaxNode | null {
    const step = this.remaining.next();

    return step.done === true ? null : step.value;
  }

  add(child: Normalised): void {
    this.done.push(child);
  }

  built(): Normalised {
    return [this.node.type, this.done];
  }
}

class ShapeWalk {
  private static readonly IDENTIFIER_TOKEN = "ID";
  private static readonly LITERAL_TOKEN = "LIT";
  private readonly kept = new Set<number>();

  constructor(private readonly vocabulary: Vocabulary) {}

  run(root: SyntaxNode): Normalised | null {
    const first = this.visit(root);

    if (first !== undefined) {
      return first;
    }

    const stack: Frame[] = [new Frame(root)];

    for (;;) {
      const frame = stack.at(-1) as Frame;
      const child = frame.next();

      if (child !== null) {
        const result = this.visit(child);

        if (result === undefined) {
          stack.push(new Frame(child));
        } else if (result !== null) {
          frame.add(result);
        }

        continue;
      }

      stack.pop();

      const parent = stack.at(-1);

      if (parent === undefined) {
        return frame.built();
      }

      parent.add(frame.built());
    }
  }

  private visit(node: SyntaxNode): Normalised | null | undefined {
    const nodeType = node.type;
    const vocabulary = this.vocabulary;

    if (vocabulary.isComment(nodeType)) {
      return null;
    }

    if (vocabulary.isLiteral(nodeType)) {
      return [ShapeWalk.LITERAL_TOKEN, []];
    }

    if (vocabulary.callTypes.has(nodeType)) {
      const callee = this.calleeOf(node);
      const leaf = callee === null ? null : this.finalName(callee);

      if (leaf !== null) {
        this.kept.add(leaf.id);
      }
    }

    if (vocabulary.isIdentifier(node)) {
      return [
        this.kept.has(node.id) ? node.text : ShapeWalk.IDENTIFIER_TOKEN,
        [],
      ];
    }

    if (node.childCount === 0) {
      return [nodeType, []];
    }

    return undefined;
  }

  private calleeOf(call: SyntaxNode): SyntaxNode | null {
    const named = this.vocabulary.child(call, this.vocabulary.fields.callee);

    if (named !== null) {
      return named;
    }

    return new Subtree(call).namedChildren()[0] ?? null;
  }

  private finalName(start: SyntaxNode): SyntaxNode | null {
    let node = start;

    for (;;) {
      if (node.childCount === 0) {
        return node;
      }

      if (!this.vocabulary.memberFields.has(node.type)) {
        return null;
      }

      const field = this.vocabulary.memberFields.get(node.type) as
        | string
        | null;
      let target = field === null ? null : node.childForFieldName(field);

      if (target === null) {
        target = new Subtree(node).namedChildren().at(-1) ?? null;
      }

      if (target === null) {
        return null;
      }

      node = target;
    }
  }
}

export class NormalisedShape {
  static readonly FINGERPRINT_DEPTH = 3;

  constructor(readonly tree: Normalised) {}

  static of(root: SyntaxNode, vocabulary: Vocabulary): NormalisedShape | null {
    const tree = new ShapeWalk(vocabulary).run(root);

    return tree === null ? null : new NormalisedShape(tree);
  }

  serialise(depth: number): string {
    return this.serialised(this.tree, depth);
  }

  fingerprints(digest: (text: string) => string): Set<string> {
    const found = new Set<string>();
    const stack: Normalised[] = [this.tree];

    for (let node = stack.pop(); node !== undefined; node = stack.pop()) {
      found.add(
        digest(this.serialised(node, NormalisedShape.FINGERPRINT_DEPTH)),
      );
      stack.push(...node[1]);
    }

    return found;
  }

  private serialised(node: Normalised, depth: number): string {
    const [label, children] = node;

    if (depth === 0 || children.length === 0) {
      return label;
    }

    const inner = children
      .map((child) => this.serialised(child, depth - 1))
      .join(",");

    return `${label}(${inner})`;
  }
}
