import type { CheckLanguages } from "../../../domain/sensing/check-languages.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface ChooseCheckLanguages {
  choose(root: RepositoryRoot, detected?: readonly string[]): CheckLanguages;
}
