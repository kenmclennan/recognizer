import { describe, expect, it } from "vitest";
import { type LanguageRule, PartlyCheckedFiles } from "../../src/index.js";
import { repositoryInLanguages } from "../fakes/files-in-languages.js";

const partlyCheckedOf = (
  ...args: ConstructorParameters<typeof PartlyCheckedFiles>
) => new PartlyCheckedFiles(...args).entries();

const TEST_FILES = [
  {
    extensions: [],
    directory_names: ["tests"],
    directory_suffixes: [],
    basename_patterns: [],
    stem_suffixes: [],
  },
];

const rule = (
  name: string,
  over: Partial<LanguageRule> = {},
): LanguageRule => ({
  name,
  extensions: [],
  files: [],
  test_files: TEST_FILES,
  supertype_links: true,
  private_imports: true,
  skip: {
    directory_names: [],
    directory_prefixes: [],
    directory_suffixes: [],
    directory_markers: [],
    file_globs: [],
  },
  ...over,
});

describe("PartlyCheckedFiles", () => {
  const repository = repositoryInLanguages({
    "b/z.py": "python",
    "a/y.py": "python",
    "k/m.kt": "kotlin",
    "g/x.go": "go",
    "s/w.swift": "swift",
  });

  it("names each partly checked language in name order with its own kinds and sorted files", () => {
    expect(
      partlyCheckedOf(repository, [
        rule("python", { supertype_links: false }),
        rule("kotlin", { private_imports: false }),
        rule("go"),
      ]),
    ).toEqual([
      { language: "kotlin", unchecked: ["private-import"], files: ["k/m.kt"] },
      {
        language: "python",
        unchecked: ["supertype"],
        files: ["a/y.py", "b/z.py"],
      },
    ]);
  });

  it("gives no entry for a language no rule publishes", () => {
    expect(
      partlyCheckedOf(repository, [
        rule("python", { supertype_links: false }),
      ]).map((entry) => entry.language),
    ).toEqual(["python"]);
  });

  it("gives no entry for a partial rule with no file in the repository", () => {
    expect(
      partlyCheckedOf(repository, [rule("ruby", { supertype_links: false })]),
    ).toEqual([]);
  });

  it("counts a kind as supplied when any rule of the name supplies it", () => {
    expect(
      partlyCheckedOf(repository, [
        rule("python", { supertype_links: false, private_imports: false }),
        rule("python", { supertype_links: true, private_imports: false }),
      ]),
    ).toEqual([
      {
        language: "python",
        unchecked: ["private-import"],
        files: ["a/y.py", "b/z.py"],
      },
    ]);
  });

  it("keeps only the named files and drops a language left with none", () => {
    expect(
      partlyCheckedOf(
        repository,
        [
          rule("python", { supertype_links: false }),
          rule("kotlin", { private_imports: false }),
        ],
        new Set(["a/y.py", "g/x.go"]),
      ),
    ).toEqual([
      { language: "python", unchecked: ["supertype"], files: ["a/y.py"] },
    ]);
  });

  it("gives none for no rules", () => {
    expect(partlyCheckedOf(repository, [])).toEqual([]);
  });
});
