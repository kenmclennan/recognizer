import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { makeTempDir } from "../../../tools/scripts/temp-dirs.mjs";
import { fileAtMergeBase } from "./merge-base-file.js";
import {
  baselineGrowth,
  checkBoundaries,
  EXCEPTIONS,
  type Exception,
  parseBaseline,
  RULES,
  type Rule,
  readBaseline,
} from "./path-boundary-check.js";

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

  it("a helper imported from run-log-files is flagged", () => {
    const source = `import { logDirectory } from "./run-log-files.js";\n`;

    expect(flaggedBy(source)).toEqual(["run-log"]);
    expect(
      flaggedBy(source, "packages/cli/src/adapters/filesystem/new.ts"),
    ).toEqual([]);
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
  });

  it("the baseline holds no line the merge base with origin/main lacks", () => {
    const atMergeBase = fileAtMergeBase(
      REPO,
      "packages/cli/test/path-boundary-baseline.txt",
    );

    expect(atMergeBase).toBeDefined();
    expect(
      baselineGrowth(readBaseline(BASELINE), parseBaseline(atMergeBase ?? "")),
    ).toEqual([]);
  });

  it("a baseline line the merge base lacks is growth and a removed line is not", () => {
    expect(baselineGrowth(["a", "b"], ["a"])).toEqual(["b"]);
    expect(baselineGrowth(["a"], ["a", "b"])).toEqual([]);
    expect(baselineGrowth([], [])).toEqual([]);
  });
});

describe("production code outside a repository adapter does not touch the other .recognizer files", () => {
  it.each([
    ["scan-run-files", `import { markerPath } from "./scan-run-paths.js";\n`],
    [
      "scan-run-files",
      `export const p = join(root, ".recognizer", "cache", "scan-running.json");\n`,
    ],
    [
      "structure-overlay",
      `export const p = join(root, ".recognizer", "cache", "overlays", "structure.json");\n`,
    ],
    [
      "structure-overlay",
      `import { writeStructureOverlay } from "./structure-overlay.js";\n`,
    ],
    [
      "config-policy",
      `export const p = join(root, ".recognizer", "config.yaml");\n`,
    ],
    ["config-policy", `export const p = ".recognizer/policy.yaml";\n`],
    ["config-policy", `import { readConfig } from "./config-files.js";\n`],
    ["serve-scratch", `export const p = \`serve-\${kind}-\${name}.json\`;\n`],
    [
      "responsibilities",
      `export const p = join(root, ".recognizer", "responsibilities.json");\n`,
    ],
  ])(
    "a spelling or helper import of each kind is flagged (%s)",
    (rule, source) => {
      expect(flaggedBy(source)).toEqual([rule]);
    },
  );

  it("prose, a type import and a non-helper import are not flagged", () => {
    expect(
      flaggedBy(
        `export const t = "Saved in .recognizer/config.yaml; findings follow on your next scan.";\n`,
      ),
    ).toEqual([]);
    expect(
      flaggedBy(`import type { ScanRunRecord } from "./scan-marker.js";\n`),
    ).toEqual([]);
    expect(
      flaggedBy(`import { refusalText } from "./scan-marker.js";\n`),
    ).toEqual([]);
    expect(
      flaggedBy(
        `import { type ScanRunRecord, readRun } from "./scan-run-io.js";\n`,
      ),
    ).toEqual(["scan-run-files"]);
  });

  it("a helper is keyed by its module", () => {
    expect(flaggedBy(`import { readRun } from "./run-log.js";\n`)).toEqual([
      "run-log",
    ]);
    expect(flaggedBy(`import { readRun } from "./scan-run-io.js";\n`)).toEqual([
      "scan-run-files",
    ]);
    expect(flaggedBy(`import { readRun } from "./scan-marker.js";\n`)).toEqual(
      [],
    );
    expect(
      flaggedBy(`import { awaitDescribeAnswer } from "./scan-run-io.js";\n`),
    ).toEqual(["scan-run-files"]);
  });

  it("the same flagged text under an adapters directory passes, and adapters-old does not", () => {
    const source = `export const p = join(root, ".recognizer", "config.yaml");\n`;

    expect(
      flaggedBy(source, "packages/cli/src/adapters/filesystem/x.ts"),
    ).toEqual([]);
    expect(flaggedBy(source, "packages/cli/src/adapters-old/x.ts")).toEqual([
      "config-policy",
    ]);
  });

  it("the mixed case for a new rule", () => {
    const spelled = `export const p = ".recognizer/config.yaml";\n`;
    const root = tree({
      "packages/cli/src/baselined.ts": spelled,
      "packages/cli/src/unlisted.ts": spelled,
      "packages/cli/src/excepted.ts": spelled,
      "packages/cli/src/clean.ts": CLEAN,
    });
    const report = check(
      root,
      [
        "config-policy packages/cli/src/baselined.ts",
        "config-policy packages/cli/src/stale.ts",
      ],
      [
        {
          rule: "config-policy",
          path: "packages/cli/src/excepted.ts",
          reason: "permanent",
        },
      ],
    )["config-policy"];

    expect(report?.unlisted).toEqual(["packages/cli/src/unlisted.ts"]);
    expect(report?.stale).toEqual(["config-policy packages/cli/src/stale.ts"]);
    expect(report?.excepted).toEqual(["packages/cli/src/excepted.ts"]);
    expect(report?.flagged).toEqual([
      "packages/cli/src/baselined.ts",
      "packages/cli/src/unlisted.ts",
    ]);
  });

  it("the rule ids and the exception", () => {
    expect(RULES.map((rule) => rule.id)).toEqual([
      "run-log",
      "findings",
      "baselines",
      "scan-run-files",
      "structure-overlay",
      "config-policy",
      "serve-scratch",
      "responsibilities",
      "scan-cache",
      "view-files",
      "recognizer-folder",
      "config-file-names",
    ]);
    expect(EXCEPTIONS).toHaveLength(4);
    expect(EXCEPTIONS[0]?.rule).toBe("config-policy");
    expect(EXCEPTIONS[0]?.path).toBe(
      "packages/core/src/domain/configuration/agent-deny-rules.specification.ts",
    );
    expect(EXCEPTIONS[0]?.reason).not.toBe("");
    expect(EXCEPTIONS.slice(1).map((one) => [one.rule, one.path])).toEqual([
      ["scan-cache", "packages/scanners/typescript/src/history.ts"],
      ["scan-cache", "packages/scanners/typescript/src/survey.ts"],
      ["recognizer-folder", "packages/scanners/typescript/src/cli.ts"],
    ]);
    expect(EXCEPTIONS.slice(1).every((one) => one.reason !== "")).toBe(true);
  });

  it("the real tree lists every flagged file and every exception", () => {
    const report = checkBoundaries({
      repositoryRoot: REPO,
      rules: RULES,
      baseline: readBaseline(BASELINE),
      exceptions: EXCEPTIONS,
    });

    for (const one of Object.values(report)) {
      expect(one.unlisted).toEqual([]);
      expect(one.stale).toEqual([]);
    }

    expect(report["config-policy"]?.excepted).toEqual([
      "packages/core/src/domain/configuration/agent-deny-rules.specification.ts",
    ]);
    expect(report["scan-cache"]?.excepted).toEqual([
      "packages/scanners/typescript/src/history.ts",
      "packages/scanners/typescript/src/survey.ts",
    ]);
    expect(report["recognizer-folder"]?.excepted).toEqual([
      "packages/scanners/typescript/src/cli.ts",
    ]);
  });
});

describe("production code outside a repository adapter does not spell the cache, view, folder or file-name paths", () => {
  it.each([
    ["scan-cache", `export const c = ".recognizer/cache";\n`],
    [
      "scan-cache",
      `export const c = join(root, ".recognizer", "cache", "scan.python.json");\n`,
    ],
    ["scan-cache", `import { cacheFile } from "./scan-cache-adapter.js";\n`],
    [
      "view-files",
      "export const u = `${repo}/.recognizer/views/${view}.json`;\n",
    ],
    ["view-files", `export const u = join(root, ".recognizer", "views");\n`],
    ["recognizer-folder", `const x = ".recognizer";\n`],
    ["recognizer-folder", `const x = ["--", ".", ":!.recognizer"];\n`],
    ["config-file-names", `status.push({ name: "config.yaml" });\n`],
  ])(
    "a spelling or helper import of each kind is flagged (%s)",
    (rule, source) => {
      expect(flaggedBy(source)).toEqual([rule]);
    },
  );

  it("prose, a type import, an application id and a non-helper name are not flagged", () => {
    expect(
      flaggedBy(
        `export const t = "the file is .recognizer/views/<name>.json";\n`,
      ),
    ).toEqual([]);
    expect(flaggedBy(`export const t = "Edit config.yaml by hand";\n`)).toEqual(
      [],
    );
    expect(
      flaggedBy(`export const t = "com.kenmclennan.recognizer";\n`),
    ).toEqual([]);
    expect(flaggedBy(`export const t = "my.recognizer";\n`)).toEqual([]);
    expect(
      flaggedBy(`import type { CACHE } from "./scan-cache-adapter.js";\n`),
    ).toEqual([]);
  });

  it("a path an earlier rule owns is claimed by that rule alone", () => {
    expect(
      flaggedBy(`export const p = ".recognizer/cache/findings";\n`),
    ).toEqual(["findings"]);
    expect(
      flaggedBy(
        `export const p = join(root, ".recognizer", "cache", "log");\n`,
      ),
    ).toEqual(["run-log"]);
    expect(
      flaggedBy(`export const p = join(root, ".recognizer", "config.yaml");\n`),
    ).toEqual(["config-policy"]);
    expect(
      flaggedBy("export const p = `${sep}.recognizer${sep}cache`;\n"),
    ).toEqual(["scan-cache", "recognizer-folder"]);
  });

  it("the same flagged text under an adapters directory passes, and adapters-old does not", () => {
    const source = `export const c = ".recognizer/cache";\n`;

    expect(
      flaggedBy(source, "packages/cli/src/adapters/filesystem/x.ts"),
    ).toEqual([]);
    expect(flaggedBy(source, "packages/cli/src/adapters-old/x.ts")).toEqual([
      "scan-cache",
    ]);
  });

  it("the mixed case for a new rule", () => {
    const spelled = `const x = ".recognizer";\n`;
    const root = tree({
      "packages/cli/src/baselined.ts": spelled,
      "packages/cli/src/unlisted.ts": spelled,
      "packages/cli/src/excepted.ts": spelled,
      "packages/cli/src/clean.ts": CLEAN,
    });
    const report = check(
      root,
      [
        "recognizer-folder packages/cli/src/baselined.ts",
        "recognizer-folder packages/cli/src/stale.ts",
      ],
      [
        {
          rule: "recognizer-folder",
          path: "packages/cli/src/excepted.ts",
          reason: "permanent",
        },
      ],
    )["recognizer-folder"];

    expect(report?.unlisted).toEqual(["packages/cli/src/unlisted.ts"]);
    expect(report?.stale).toEqual([
      "recognizer-folder packages/cli/src/stale.ts",
    ]);
    expect(report?.excepted).toEqual(["packages/cli/src/excepted.ts"]);
    expect(report?.flagged).toEqual([
      "packages/cli/src/baselined.ts",
      "packages/cli/src/unlisted.ts",
    ]);
  });
});
