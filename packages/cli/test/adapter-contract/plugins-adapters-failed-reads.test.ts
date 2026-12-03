import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { RepositoryRoot } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { makeTempDir } from "../../../../tools/scripts/temp-dirs.mjs";
import { RepositoryChecksAdapter } from "../../src/adapters/plugins/repository-checks-adapter.js";
import { ScannersAdapter } from "../../src/adapters/plugins/scanners-adapter.js";
import { type Io, nodeIo } from "../../src/cli.js";

function emptyRepository(): RepositoryRoot {
  return RepositoryRoot.of(makeTempDir("recognizer-failed-reads-"));
}

function repositoryWithFile(path: string, text: string): RepositoryRoot {
  const root = emptyRepository();
  const file = join(root.value, path);

  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, text);

  return root;
}

function deniedIo(): Io {
  return {
    ...nodeIo(),
    readDir: () => {
      throw Object.assign(new Error("permission denied"), { code: "EACCES" });
    },
  };
}

describe("RepositoryChecksAdapter on a read it cannot complete", () => {
  it("answers not a directory only for a missing path or a file", () => {
    const adapter = new RepositoryChecksAdapter(nodeIo());
    const root = repositoryWithFile("a.txt", "x");

    expect(adapter.isDirectory(root)).toBe(true);
    expect(
      adapter.isDirectory(RepositoryRoot.of(join(root.value, "gone"))),
    ).toBe(false);
    expect(
      adapter.isDirectory(RepositoryRoot.of(join(root.value, "a.txt"))),
    ).toBe(false);
  });

  it("raises when the folder exists but cannot be read", () => {
    const adapter = new RepositoryChecksAdapter(deniedIo());

    expect(() => adapter.isDirectory(emptyRepository())).toThrow(
      "permission denied",
    );
  });

  it("reads no suites from a missing config and reports a config it cannot parse", () => {
    const adapter = new RepositoryChecksAdapter(nodeIo());
    const broken = repositoryWithFile(
      ".recognizer/config.yaml",
      "tests: [unclosed\n",
    );

    expect(adapter.suites(emptyRepository())).toEqual({
      kind: "read",
      suites: undefined,
    });
    expect(adapter.suites(broken).kind).toBe("unreadable");
  });

  it("reports a policy that is not YAML as unparsed with no keys", () => {
    const adapter = new RepositoryChecksAdapter(nodeIo());
    const root = repositoryWithFile(
      ".recognizer/policy.yaml",
      "forbid: [unclosed\n",
    );
    const facts = adapter.policyFacts(root);

    expect(facts.kind === "read" && facts.keys).toEqual([]);
    expect(
      facts.kind === "read" && !facts.parsed.ok && facts.parsed.messages[0],
    ).toMatch(/^policy is not valid YAML: /);
  });
});

describe("ScannersAdapter.cachedLanguages on a read it cannot complete", () => {
  it("answers no languages when the cache folder is missing", () => {
    expect(
      new ScannersAdapter(nodeIo()).cachedLanguages(emptyRepository()),
    ).toEqual([]);
  });

  it("raises when the cache folder exists but cannot be read", () => {
    const root = repositoryWithFile(".recognizer/cache/.gitignore", "*\n");

    expect(() => new ScannersAdapter(deniedIo()).cachedLanguages(root)).toThrow(
      "permission denied",
    );
  });
});
