import type { LanguageRule } from "./language-rule.js";
import type { Repository } from "./repository.js";
import { uncheckedByLanguageOf } from "./unchecked-kinds.js";

export interface PartlyChecked {
  language: string;
  unchecked: string[];
  files: string[];
}

const byCodeUnit = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export function partlyCheckedOf(
  repository: Repository,
  rules: readonly LanguageRule[],
  named?: ReadonlySet<string>,
): PartlyChecked[] {
  const entries: PartlyChecked[] = [];

  for (const { language, unchecked } of uncheckedByLanguageOf(rules)) {
    const files = [
      ...new Set(
        repository.files
          .filter(
            (file) =>
              file.language === language &&
              (named === undefined || named.has(file.path)),
          )
          .map((file) => file.path),
      ),
    ].sort(byCodeUnit);

    if (files.length > 0) {
      entries.push({ language, unchecked, files });
    }
  }

  return entries;
}
