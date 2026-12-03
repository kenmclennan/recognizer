import type { GrammarRule } from "@recognizer/core";

export interface GrammarRules {
  rules(): GrammarRule[];
}
