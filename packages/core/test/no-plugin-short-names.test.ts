import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { makeTempDir } from "../../../tools/scripts/temp-dirs.mjs";
import {
  checkShortNames,
  countShortNames,
  readBaseline,
} from "./no-plugin-short-names-check.js";

const REPO = join(__dirname, "../../..");
const SOURCE_DIRECTORY = "packages/core/src";
const BASELINE = join(
  REPO,
  "packages/core/test/no-plugin-short-names-baseline.txt",
);

const BUILT_IN_PLUGINS = ["structure"];

function names(count: number): string {
  return `export const picked = [${Array.from({ length: count }, () => '"structure"').join(", ")}];\n`;
}

function tree(files: Record<string, string>): string {
  const root = makeTempDir("no-plugin-short-names-");

  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }

  return root;
}

function check(root: string, baseline: Record<string, number>) {
  return checkShortNames({
    repositoryRoot: root,
    sourceDirectory: "src",
    names: BUILT_IN_PLUGINS,
    baseline,
  });
}

describe("core names no built-in plugin by its short name", () => {
  it.each([
    ["a double-quoted literal", 1, `const a = "structure";`],
    ["a single-quoted literal", 1, `const a = 'structure';`],
    ["a template literal", 1, "const a = `structure`;"],
    ["two literals on one line", 2, `a === "structure" || b === "structure"`],
    ["a longer word", 0, `const a = "structures";`],
    ["a word inside a sentence", 0, `const a = "the structure sensor";`],
    ["an identifier", 0, `const structure = 1;`],
  ])("%s counts %i", (_name, expected, text) => {
    expect(countShortNames(text, BUILT_IN_PLUGINS)).toBe(expected);
  });

  it("an unlisted file with one hit fails", () => {
    const root = tree({ "src/new.ts": names(1), "src/ok.ts": "export {};\n" });

    expect(check(root, {}).unlisted).toEqual(["src/new.ts"]);
  });

  it("a count above its baseline fails", () => {
    const root = tree({ "src/listed.ts": names(3) });
    const report = check(root, { "src/listed.ts": 2 });

    expect(report.over).toEqual(["src/listed.ts"]);
    expect(report.unlisted).toEqual([]);
    expect(report.stale).toEqual([]);
  });

  it("a count equal to its baseline passes", () => {
    const root = tree({ "src/listed.ts": names(2) });
    const report = check(root, { "src/listed.ts": 2 });

    expect(report.over).toEqual([]);
    expect(report.unlisted).toEqual([]);
    expect(report.stale).toEqual([]);
  });

  it("a count below its baseline fails until the baseline is lowered", () => {
    const root = tree({ "src/listed.ts": names(1), "src/gone.ts": "" });
    const report = check(root, { "src/listed.ts": 2, "src/gone.ts": 1 });

    expect(report.stale).toEqual(["src/listed.ts", "src/gone.ts"]);
    expect(check(root, { "src/listed.ts": 1 }).stale).toEqual([]);
  });

  it("a baseline lists a path once per hit", () => {
    const root = tree({
      "baseline.txt": "# comment\nsrc/a.ts\nsrc/a.ts\n\nsrc/b/c.ts\nsrc/a.ts\n",
    });

    expect(readBaseline(join(root, "baseline.txt"))).toEqual({
      "src/a.ts": 3,
      "src/b/c.ts": 1,
    });
  });

  it("the real tree matches its baseline", () => {
    const report = checkShortNames({
      repositoryRoot: REPO,
      sourceDirectory: SOURCE_DIRECTORY,
      names: BUILT_IN_PLUGINS,
      baseline: readBaseline(BASELINE),
    });

    expect(report.unlisted).toEqual([]);
    expect(report.over).toEqual([]);
    expect(report.stale).toEqual([]);
  });
});
