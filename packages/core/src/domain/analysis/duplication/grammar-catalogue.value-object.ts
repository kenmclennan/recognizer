import type { GrammarRule } from "./grammar-rule.value-object.js";
import type { SourceFileName } from "./source-file-name.value-object.js";

export class GrammarCatalogue {
  constructor(readonly rules: readonly GrammarRule[]) {}

  ruleFor(file: SourceFileName): GrammarRule | null {
    const extension = file.extension();

    if (extension === null) {
      return null;
    }

    return (
      this.rules.find((rule) => rule.extensions.includes(extension)) ?? null
    );
  }
}
