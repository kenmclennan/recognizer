import type {
  FunctionNameRule,
  GrammarRule,
} from "./grammar-rule.value-object.js";
import { Subtree } from "./subtree.value-object.js";
import type { SyntaxNode } from "./syntax.port.js";
import { Vocabulary } from "./vocabulary.value-object.js";

export class FoundFunction {
  constructor(
    readonly node: SyntaxNode,
    readonly qualified: string,
  ) {}

  startLine(): number {
    return this.node.startPosition.row + 1;
  }

  endLine(): number {
    return this.node.endPosition.row + 1;
  }
}

export class FunctionSearch {
  private readonly vocabulary: Vocabulary;
  private readonly scopeTypes: ReadonlySet<string>;

  constructor(readonly rule: GrammarRule) {
    this.vocabulary = Vocabulary.of(rule);
    this.scopeTypes = new Set(rule.scope_types);
  }

  in(root: SyntaxNode): FoundFunction[] {
    const found: FoundFunction[] = [];
    const stack: [SyntaxNode, readonly string[]][] = [[root, []]];

    for (let entry = stack.pop(); entry !== undefined; entry = stack.pop()) {
      const [node, scope] = entry;
      let inner = scope;
      const name = this.functionName(node);

      if (name !== null) {
        found.push(new FoundFunction(node, [...scope, name].join(".")));
        inner = [...scope, name];
      } else if (this.scopeTypes.has(node.type)) {
        const scopeName = this.vocabulary.nameOf(node);

        if (scopeName !== null) {
          inner = [...scope, scopeName];
        }
      }

      const children = new Subtree(node).children();

      for (let i = children.length - 1; i >= 0; i -= 1) {
        stack.push([children[i] as SyntaxNode, inner]);
      }
    }

    return found;
  }

  private functionName(node: SyntaxNode): string | null {
    if (this.rule.function_types.includes(node.type)) {
      const naming = this.rule.function_names.find(
        (one) => one.type === node.type,
      );

      return naming === undefined
        ? this.vocabulary.nameOf(node)
        : this.namedByRule(node, naming);
    }

    if (this.rule.bound_function_types.includes(node.type)) {
      return this.vocabulary.boundName(node);
    }

    return null;
  }

  private namedByRule(
    node: SyntaxNode,
    naming: FunctionNameRule,
  ): string | null {
    if (naming.requires_field !== undefined) {
      const required = node.childForFieldName(naming.requires_field);

      if (required === null) {
        return null;
      }

      if (
        naming.requires_field_type !== undefined &&
        required.type !== naming.requires_field_type
      ) {
        return null;
      }
    }

    const base =
      naming.literal !== undefined
        ? naming.literal
        : naming.name_field === undefined
          ? null
          : (node.childForFieldName(naming.name_field)?.text ?? null);

    return naming.prefix === undefined ? base : `${naming.prefix}${base ?? ""}`;
  }
}
