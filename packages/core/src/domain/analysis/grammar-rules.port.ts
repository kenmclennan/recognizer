import type { GrammarRule } from "./duplication/grammar-rule.value-object.js";

export interface GrammarRules {
  rules(): GrammarRule[];
}
