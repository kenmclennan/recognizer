import type { GrammarRule } from "../../../domain/analysis/duplication/grammar-rule.value-object.js";

export interface GrammarRules {
  rules(): GrammarRule[];
}
