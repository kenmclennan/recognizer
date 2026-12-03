import type { GrammarRule } from "./measurement/duplication/grammar-rule.port.js";

export interface GrammarRules {
  rules(): GrammarRule[];
}
