import type { DuplicationSettings } from "../../duplication-settings.js";
import { ComparedSpan } from "./compared-span.value-object.js";
import { DuplicationUnit } from "./duplication-unit.value-object.js";
import { FunctionSearch } from "./found-function.value-object.js";
import type { GrammarRule } from "./grammar-rule.value-object.js";
import { NormalisedShape } from "./normalised-shape.value-object.js";
import { Subtree } from "./subtree.value-object.js";
import type { SyntaxNode } from "./syntax.port.js";
import { TrivialShape } from "./trivial-shape.specification.js";
import { Vocabulary } from "./vocabulary.value-object.js";

export class FunctionUnits {
  constructor(
    readonly rule: GrammarRule,
    readonly settings: DuplicationSettings,
    private readonly digest: (text: string) => string,
  ) {}

  in(module: string, root: SyntaxNode): DuplicationUnit[] {
    const rule = this.rule;
    const settings = this.settings;
    const vocabulary = Vocabulary.of(rule);
    const trivial = new TrivialShape(vocabulary);
    const units: DuplicationUnit[] = [];

    for (const found of new FunctionSearch(rule).in(root)) {
      const node = found.node;
      const span = ComparedSpan.of(node, rule);

      if (span === null || node.hasError || span.lines < settings.min_lines) {
        continue;
      }

      if (
        new Subtree(span.node).size() < settings.min_nodes ||
        trivial.isSatisfiedBy(node)
      ) {
        continue;
      }

      const shape = NormalisedShape.of(span.node, vocabulary);

      if (shape === null) {
        continue;
      }

      units.push(
        new DuplicationUnit({
          module,
          file: module,
          qualified: found.qualified,
          startLine: found.startLine(),
          endLine: found.endLine(),
          startIndex: node.startIndex,
          endIndex: node.endIndex,
          floorLines: span.lines,
          fingerprints: shape.fingerprints(this.digest),
          identity: "",
        }),
      );
    }

    return units;
  }
}
