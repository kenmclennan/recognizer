import { describe, expect, it } from "vitest";
import { type LanguageRule, UncheckedKinds } from "../../src/index.js";

const uncheckedKindsOf = (rule: LanguageRule | null) =>
  new UncheckedKinds(rule).kinds();

const ALL = ["test-file", "supertype", "private-import"];

const TEST_FILES = [
  {
    extensions: [".py"],
    directory_names: [],
    directory_suffixes: [],
    basename_patterns: [],
    stem_suffixes: [],
  },
];

const ruleWith = (over: Partial<LanguageRule>): LanguageRule => ({
  name: "alpha",
  extensions: [".a"],
  files: [],
  skip: {
    directory_names: [],
    directory_prefixes: [],
    directory_suffixes: [],
    directory_markers: [],
    file_globs: [],
  },
  ...over,
});

describe("UncheckedKinds", () => {
  it("names all three kinds for a language no scanner publishes", () => {
    expect(uncheckedKindsOf(null)).toEqual(ALL);
  });

  it("names the other two when only test files are supplied", () => {
    expect(uncheckedKindsOf(ruleWith({ test_files: TEST_FILES }))).toEqual([
      "supertype",
      "private-import",
    ]);
  });

  it("names test-file when supertypes and private imports are supplied", () => {
    expect(
      uncheckedKindsOf(
        ruleWith({ supertype_links: true, private_imports: true }),
      ),
    ).toEqual(["test-file"]);
  });

  it("names nothing when all three are supplied", () => {
    expect(
      uncheckedKindsOf(
        ruleWith({
          test_files: TEST_FILES,
          supertype_links: true,
          private_imports: true,
        }),
      ),
    ).toEqual([]);
  });

  it("counts an empty test_files list as lacking test-file", () => {
    expect(
      uncheckedKindsOf(
        ruleWith({
          test_files: [],
          supertype_links: true,
          private_imports: true,
        }),
      ),
    ).toEqual(["test-file"]);
  });

  it("counts false flags as lacking their kinds", () => {
    expect(
      uncheckedKindsOf(
        ruleWith({
          test_files: TEST_FILES,
          supertype_links: false,
          private_imports: false,
        }),
      ),
    ).toEqual(["supertype", "private-import"]);
  });
});
