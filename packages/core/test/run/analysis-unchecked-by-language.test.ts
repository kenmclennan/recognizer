import { describe, expect, it } from "vitest";
import { analysisDescriptorOf, type LanguageRule } from "../../src/index.js";

const SKIP = {
  directory_names: [],
  directory_prefixes: [],
  directory_suffixes: [],
  directory_markers: [],
  file_globs: [],
};

const TEST_FILES = [
  {
    extensions: [],
    directory_names: ["tests"],
    directory_suffixes: [],
    directory_prefixes: [],
    basename_patterns: [],
    stem_suffixes: [],
  },
];

function rule(name: string, over: Partial<LanguageRule> = {}): LanguageRule {
  return {
    name,
    extensions: [`.${name}`],
    files: [],
    skip: SKIP,
    test_files: TEST_FILES,
    supertype_links: true,
    private_imports: true,
    ...over,
  } as LanguageRule;
}

function byLanguage(rules?: LanguageRule[]) {
  return analysisDescriptorOf("off", null, rules).uncheckedByLanguage;
}

describe("analysis descriptor unchecked kinds per language", () => {
  it("reports the kind a rule lacks", () => {
    expect(byLanguage([rule("alpha", { supertype_links: false })])).toEqual([
      { language: "alpha", display: "alpha", unchecked: ["supertype"] },
    ]);
  });

  it("gives a language whose rules supply every kind no entry", () => {
    expect(byLanguage([rule("alpha")])).toEqual([]);
  });

  it("gives one entry when one of two languages is partial", () => {
    expect(
      byLanguage([
        rule("alpha"),
        rule("beta", { private_imports: false, supertype_links: false }),
      ]),
    ).toEqual([
      {
        language: "beta",
        display: "beta",
        unchecked: ["supertype", "private-import"],
      },
    ]);
  });

  it("counts a kind as supplied when any rule of the name supplies it", () => {
    expect(
      byLanguage([
        rule("alpha", { private_imports: false }),
        rule("alpha", { supertype_links: false, private_imports: false }),
      ]),
    ).toEqual([
      { language: "alpha", display: "alpha", unchecked: ["private-import"] },
    ]);
    expect(
      byLanguage([
        rule("alpha"),
        rule("alpha", { supertype_links: false, private_imports: false }),
      ]),
    ).toEqual([]);
  });

  it("sorts by language name whatever the input order", () => {
    const lacking = { supertype_links: false } as const;

    expect(
      byLanguage([rule("b", lacking), rule("B", lacking), rule("a", lacking)]),
    ).toEqual([
      { language: "B", display: "B", unchecked: ["supertype"] },
      { language: "a", display: "a", unchecked: ["supertype"] },
      { language: "b", display: "b", unchecked: ["supertype"] },
    ]);
  });

  it("carries the display name a rule publishes and falls back to the name", () => {
    expect(
      byLanguage([
        rule("alpha", { supertype_links: false, display: "Alpha" }),
        rule("beta", { supertype_links: false }),
        rule("gamma", { supertype_links: false, display: "" }),
      ]),
    ).toEqual([
      { language: "alpha", display: "Alpha", unchecked: ["supertype"] },
      { language: "beta", display: "beta", unchecked: ["supertype"] },
      { language: "gamma", display: "gamma", unchecked: ["supertype"] },
    ]);
  });

  it("publishes an empty list with no rules argument", () => {
    expect(byLanguage()).toEqual([]);
  });
});
