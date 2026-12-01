import type { LanguageRule } from "./language-rule.js";

export interface LanguageUnchecked {
  language: string;
  display: string;
  unchecked: string[];
}

export const RULE_KINDS = ["test-file", "supertype", "private-import"] as const;

export function uncheckedKindsOf(rule: LanguageRule | null): string[] {
  const supplied = {
    "test-file": (rule?.test_files?.length ?? 0) > 0,
    supertype: rule?.supertype_links === true,
    "private-import": rule?.private_imports === true,
  };

  return RULE_KINDS.filter((kind) => !supplied[kind]);
}

export function uncheckedByLanguageOf(
  rules: readonly LanguageRule[],
): LanguageUnchecked[] {
  const merged = new Map<string, LanguageRule>();

  for (const rule of rules) {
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

  return [...merged.values()]
    .map((rule) => ({
      language: rule.name,
      display:
        rule.display !== undefined && rule.display !== ""
          ? rule.display
          : rule.name,
      unchecked: uncheckedKindsOf(rule),
    }))
    .filter(({ unchecked }) => unchecked.length > 0)
    .sort((a, b) =>
      a.language < b.language ? -1 : a.language > b.language ? 1 : 0,
    );
}
