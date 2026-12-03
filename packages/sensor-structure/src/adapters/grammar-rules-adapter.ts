import type { InstalledPlugin } from "@recognizer/core";
import type { GrammarRules } from "../domain/grammar-rules.port.js";
import type { GrammarRule } from "../domain/measurement/duplication/grammar-rule.port.js";

export class GrammarRulesAdapter implements GrammarRules {
  constructor(private readonly installed: () => readonly InstalledPlugin[]) {}

  rules(): GrammarRule[] {
    const ordered = [...this.installed()].sort((a, b) =>
      a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
    );
    const seen = new Set<string>();
    const rules: GrammarRule[] = [];

    for (const scanner of ordered) {
      for (const language of scanner.manifest.languages ?? []) {
        const grammars = (language as { grammars?: GrammarRule[] }).grammars;

        for (const rule of grammars ?? []) {
          if (!seen.has(rule.name)) {
            seen.add(rule.name);
            rules.push({
              ...rule,
              function_names: rule.function_names ?? [],
              span: rule.span ?? null,
              vocabulary: rule.vocabulary ?? null,
            });
          }
        }
      }
    }

    return rules;
  }
}
