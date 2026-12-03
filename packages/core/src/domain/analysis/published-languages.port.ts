import type { LanguageRule } from "../language-rule.js";

export interface PublishedLanguages {
  rules(): LanguageRule[];
}
