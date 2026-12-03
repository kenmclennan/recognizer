import type { LanguageRule } from "../language-rule.js";

export interface LanguageUnchecked {
  readonly language: string;
  readonly display: string;
  readonly unchecked: readonly string[];
}

export class UncheckedKinds {
  private static readonly RULE_KINDS = [
    "test-file",
    "supertype",
    "private-import",
  ] as const;

  constructor(private readonly rule: LanguageRule | null) {}

  kinds(): string[] {
    const supplied = {
      "test-file": (this.rule?.test_files?.length ?? 0) > 0,
      supertype: this.rule?.supertype_links === true,
      "private-import": this.rule?.private_imports === true,
    };

    return UncheckedKinds.RULE_KINDS.filter((kind) => !supplied[kind]);
  }
}

export class UncheckedLanguages {
  constructor(private readonly rules: readonly LanguageRule[]) {}

  list(): LanguageUnchecked[] {
    return [...this.merged().values()]
      .map((rule) => ({
        language: rule.name,
        display:
          rule.display !== undefined && rule.display !== ""
            ? rule.display
            : rule.name,
        unchecked: new UncheckedKinds(rule).kinds(),
      }))
      .filter(({ unchecked }) => unchecked.length > 0)
      .sort((a, b) =>
        a.language < b.language ? -1 : a.language > b.language ? 1 : 0,
      );
  }

  private merged(): Map<string, LanguageRule> {
    const merged = new Map<string, LanguageRule>();

    for (const rule of this.rules) {
      const held = merged.get(rule.name);

      if (held === undefined) {
        merged.set(rule.name, {
          ...rule,
          test_files: [...(rule.test_files ?? [])],
        });

        continue;
      }

      merged.set(rule.name, {
        ...held,
        test_files: [...(held.test_files ?? []), ...(rule.test_files ?? [])],
        display:
          held.display === undefined || held.display === ""
            ? rule.display
            : held.display,
        supertype_links:
          held.supertype_links === true || rule.supertype_links === true,
        private_imports:
          held.private_imports === true || rule.private_imports === true,
      });
    }

    return merged;
  }
}
