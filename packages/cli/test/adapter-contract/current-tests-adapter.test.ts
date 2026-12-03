import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  type LanguageRule,
  RepositoryRoot,
  TestsDigest,
} from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { makeTempDir } from "../../../../tools/scripts/temp-dirs.mjs";
import { TestHashesAdapter } from "../../src/adapters/filesystem/filesystem-test-hashes-adapter.js";
import { RepositoryFilesAdapter } from "../../src/adapters/filesystem/repository-files-adapter.js";
import { SourceFilesAdapter } from "../../src/adapters/filesystem/source-files-adapter.js";
import { nodeIo } from "../../src/cli.js";

function rule(published: boolean): LanguageRule {
  return {
    name: "python",
    extensions: [".py"],
    files: [],
    ...(published
      ? {
          test_files: [
            {
              extensions: [],
              directory_names: ["tests"],
              directory_suffixes: [],
              basename_patterns: [],
              stem_suffixes: [],
            },
          ],
        }
      : {}),
    skip: {
      directory_names: [],
      directory_prefixes: [],
      directory_suffixes: [],
      directory_markers: [],
      file_globs: [],
    },
  };
}

const DIGEST = {
  sha1Prefix: (text: string) => text,
  sha256: (text: string) => `sha:${text}`,
};

function hashesOver(rules: LanguageRule[], content: string): TestHashesAdapter {
  return new TestHashesAdapter({
    repositoryFiles: {
      list: () => ({ from: "git" as const, paths: ["tests/a.py"] }),
    },
    source: { hashOf: () => content },
    testReports: {
      entries: () => ({
        kind: "reported" as const,
        entries: new Map<string, string>(),
      }),
    },
    languages: { rules: () => rules },
  });
}

function currentOf(hashes: TestHashesAdapter): string | null {
  return TestsDigest.over(
    hashes.read(RepositoryRoot.of("/r"), new Map()),
    DIGEST,
  ).value();
}

describe("the current tests digest the service compares results against", () => {
  it("a_scanner_that_publishes_test_rules_gives_a_digest_that_follows_the_test_files", () => {
    const published = hashesOver([rule(true)], "h1");
    const first = currentOf(published);
    const second = currentOf(hashesOver([rule(true)], "h2"));

    expect(published.published()).toBe(true);
    expect(first).not.toBeNull();
    expect(second).not.toBe(first);
  });

  it("no_scanner_publishing_test_rules_leaves_the_digest_unknown_so_a_result_is_not_called_out_of_date", () => {
    expect(hashesOver([rule(false)], "h1").published()).toBe(false);
    expect(hashesOver([], "h1").published()).toBe(false);
  });
});

describe("the tests digest in a folder that is not a git repository", () => {
  function plainFolder(): string {
    const root = makeTempDir("recognizer-plain-tests-");

    mkdirSync(join(root, "tests"));
    mkdirSync(join(root, "dist", "tests"), { recursive: true });
    writeFileSync(join(root, "tests", "a.py"), "one");
    writeFileSync(join(root, "dist", "tests", "b.py"), "one");

    return root;
  }

  function digestOf(root: string): string | null {
    return TestsDigest.over(
      new TestHashesAdapter({
        source: new SourceFilesAdapter(nodeIo()),
        repositoryFiles: new RepositoryFilesAdapter(nodeIo()),
        testReports: {
          entries: () => ({
            kind: "reported" as const,
            entries: new Map<string, string>(),
          }),
        },
        languages: { rules: () => [rule(true)] },
      }).read(RepositoryRoot.of(root), new Map()),
      DIGEST,
    ).value();
  }

  it("a_test_edit_changes_the_digest_without_git", () => {
    const root = plainFolder();
    const before = digestOf(root);

    writeFileSync(join(root, "tests", "a.py"), "two");

    expect(before).not.toBeNull();
    expect(digestOf(root)).not.toBe(before);
  });

  it("an_edit_under_a_skipped_directory_leaves_the_digest_alone_without_git", () => {
    const root = plainFolder();
    const before = digestOf(root);

    writeFileSync(join(root, "dist", "tests", "b.py"), "two");

    expect(digestOf(root)).toBe(before);
  });
});
