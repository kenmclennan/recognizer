import type { LanguageRule } from "../language-rule.js";
import type { Repository } from "../repository.js";
import { UncheckedLanguages } from "./unchecked-kinds.value-object.js";

export interface PartlyChecked {
  readonly language: string;
  readonly unchecked: readonly string[];
  readonly files: readonly string[];
}

export class PartlyCheckedFiles {
  constructor(
    private readonly repository: Repository,
    private readonly rules: readonly LanguageRule[],
    private readonly named?: ReadonlySet<string>,
  ) {}

  entries(): PartlyChecked[] {
    const entries: PartlyChecked[] = [];

    for (const { language, unchecked } of new UncheckedLanguages(
      this.rules,
    ).list()) {
      const files = [
        ...new Set(
          this.repository.files
            .filter(
              (file) =>
                file.language === language &&
                (this.named === undefined || this.named.has(file.path)),
            )
            .map((file) => file.path),
        ),
      ].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

      if (files.length > 0) {
        entries.push({ language, unchecked, files });
      }
    }

    return entries;
  }
}
