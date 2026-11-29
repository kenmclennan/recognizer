import type { LanguageRule } from "../../../domain/language-rule.js";

export interface PublishedRules {
  rules(): LanguageRule[];
}
