import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { makeTempDir } from "../../../tools/scripts/temp-dirs.mjs";
import {
  checkBoundaries,
  EXCEPTIONS,
  type Exception,
  RULES,
  type Rule,
  readBaseline,
} from "./path-boundary-check";

const REPO = join(__dirname, "../../..");
const BASELINE = join(REPO, "packages/cli/test/path-boundary-baseline.txt");

const CLEAN = `export const fine = 1;\n`;

function tree(files: Record<string, string>): string {
  const root = makeTempDir("path-boundary-");

  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }

  return root;
}

function check(
  root: string,
  baseline: string[] = [],
  exceptions: Exception[] = [],
  rules: Rule[] = RULES,
) {
  return checkBoundaries({ repositoryRoot: root, rules, baseline, exceptions });
}

function flaggedBy(source: string, path = "packages/cli/src/new.ts") {
  const report = check(tree({ [path]: source }));

  return Object.entries(report)
    .filter(([, one]) => one.flagged.includes(path))
    .map(([id]) => id);
}

describe("production code outside a repository adapter does not touch the run-log, findings or baselines files", () => {
  it.each([
    ["run-log", `join(root, ".recognizer", "cache", "log")`],
    ["findings", `join(root, ".recognizer", "cache", "findings")`],
    ["baselines", `join(root, ".recognizer", "baselines", "violations.json")`],
  ])("a joined path spelling is flagged (%s)", (rule, source) => {
    expect(flaggedBy(`export const p = ${source};\n`)).toEqual([rule]);
  });

  it("a single-literal path is flagged", () => {
    expect(flaggedBy(`export const p = ".recognizer/cache/log";\n`)).toEqual([
      "run-log",
    ]);
  });

  it("a literal with spaces is not", () => {
    expect(
      flaggedBy(
        `export const p = "A log of this run is saved in .recognizer/cache/log";\n`,
      ),
    ).toEqual([]);
  });

  it("a join ending in the findings segment is flagged", () => {
    expect(
      flaggedBy(`export const p = join(base(root, scope), "findings");\n`),
    ).toEqual(["findings"]);
    expect(flaggedBy(`export const p = run("sense", "findings");\n`)).toEqual(
      [],
    );
  });

  it("a value import of a helper is flagged, a type import is not", () => {
    expect(flaggedBy(`import { logDirectory } from "./run-log.js";\n`)).toEqual(
      ["run-log"],
    );
    expect(
      flaggedBy(`import type { RunRecord } from "./run-log.js";\n`),
    ).toEqual([]);
    expect(
      flaggedBy(`export type { RunEntry } from "./run-log.js";\n`),
    ).toEqual([]);
    expect(
      flaggedBy(`import { type RunRecord, recordRun } from "./run-log.js";\n`),
    ).toEqual(["run-log"]);
    expect(flaggedBy(`import { requireBy } from "./run-log.js";\n`)).toEqual(
      [],
    );
  });

  it("the same flagged text under an adapters directory passes", () => {
    expect(
      flaggedBy(
        `export const p = ".recognizer/cache/log";\n`,
        "packages/cli/src/adapters/filesystem/log-adapter.ts",
      ),
    ).toEqual([]);
  });

  it("a directory named adapters-old is not an adapter", () => {
    expect(
      flaggedBy(
        `export const p = ".recognizer/cache/log";\n`,
        "packages/cli/src/adapters-old/log-adapter.ts",
      ),
    ).toEqual(["run-log"]);
  });

  it("an unlisted flagged file fails and a stale baseline line fails", () => {
    const root = tree({
      "packages/cli/src/new.ts": `export const p = ".recognizer/cache/log";\n`,
    });
    const report = check(root, ["run-log packages/cli/src/gone.ts"])["run-log"];

    expect(report?.unlisted).toEqual(["packages/cli/src/new.ts"]);
    expect(report?.stale).toEqual(["run-log packages/cli/src/gone.ts"]);
  });

  it("the mixed case", () => {
    const spelled = `export const p = ".recognizer/cache/log";\n`;
    const root = tree({
      "packages/cli/src/baselined.ts": spelled,
      "packages/cli/src/unlisted.ts": spelled,
      "packages/cli/src/excepted.ts": spelled,
      "packages/cli/src/clean.ts": CLEAN,
    });
    const report = check(
      root,
      [
        "run-log packages/cli/src/baselined.ts",
        "run-log packages/cli/src/stale.ts",
      ],
      [
        {
          rule: "run-log",
          path: "packages/cli/src/excepted.ts",
          reason: "permanent",
        },
      ],
    )["run-log"];

    expect(report?.unlisted).toEqual(["packages/cli/src/unlisted.ts"]);
    expect(report?.stale).toEqual(["run-log packages/cli/src/stale.ts"]);
    expect(report?.excepted).toEqual(["packages/cli/src/excepted.ts"]);
    expect(report?.flagged).toEqual([
      "packages/cli/src/baselined.ts",
      "packages/cli/src/unlisted.ts",
    ]);
  });

  it("a rule table accepts a second rule with its own scope", () => {
    const second: Rule = {
      id: "app-no-cli",
      scope: ["packages/app/src"],
      allowed: () => false,
      violates: (text) => /from "recognizer"/.test(text),
    };
    const root = tree({
      "packages/app/src/uses.ts": `import { x } from "recognizer";\n`,
      "packages/cli/src/new.ts": `export const p = ".recognizer/cache/log";\n`,
    });
    const report = check(root, [], [], [...RULES, second]);

    expect(report["app-no-cli"]?.flagged).toEqual(["packages/app/src/uses.ts"]);
    expect(report["run-log"]?.flagged).toEqual(["packages/cli/src/new.ts"]);
    expect(report.findings?.flagged).toEqual([]);
  });

  it("the real tree matches its baseline", () => {
    const baseline = readBaseline(BASELINE);
    const report = checkBoundaries({
      repositoryRoot: REPO,
      rules: RULES,
      baseline,
      exceptions: EXCEPTIONS,
    });
    const flagged = Object.values(report).flatMap((one) => one.flagged);

    expect(Object.values(report).flatMap((one) => one.unlisted)).toEqual([]);
    expect(Object.values(report).flatMap((one) => one.stale)).toEqual([]);
    expect(flagged.length).toBe(baseline.length);
    expect(baseline.length).toBe(10);
  });
});
