import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

export type Rule = {
  id: string;
  scope: string[];
  allowed: (path: string) => boolean;
  violates: (text: string) => boolean;
};

export type Exception = { rule: string; path: string; reason: string };

export type RuleReport = {
  flagged: string[];
  excepted: string[];
  unlisted: string[];
  stale: string[];
};

const SKIPPED_FOLDERS = ["node_modules", "dist", "src-tauri"];

function filesUnder(directory: string): string[] {
  if (!existsSync(directory)) {
    return [];
  }

  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);

    if (entry.isDirectory()) {
      return SKIPPED_FOLDERS.includes(entry.name) ? [] : filesUnder(path);
    }

    return entry.name.endsWith(".ts") ? [path] : [];
  });
}

export function inAdapter(path: string): boolean {
  return path.split("/").includes("adapters");
}

const QUOTE = "[\"'`]";

function singleLiteral(...paths: string[]): RegExp {
  const alternatives = paths
    .map((path) => path.replace(/[.\\/]/g, "\\$&"))
    .join("|");

  return new RegExp(`(${QUOTE})[^"'\`\\s]*(?:${alternatives})[^"'\`\\s]*\\1`);
}

function adjacentSegments(first: string, second: string): RegExp {
  return new RegExp(
    `${QUOTE}${first}${QUOTE}\\s*,\\s*${QUOTE}${second.replace(".", "\\.")}${QUOTE}`,
  );
}

const FINDINGS_JOIN = new RegExp(
  `(?<![\\w$])join\\((?:[^()]|\\([^()]*\\))*,\\s*${QUOTE}findings${QUOTE}\\s*,?\\s*\\)`,
);

const IMPORT_LIST = /import\s*\{([^}]*)\}\s*from\s*["']([^"']+)["']/g;

export function importedValues(
  text: string,
): { module: string; name: string }[] {
  return [...text.matchAll(IMPORT_LIST)].flatMap((match) => {
    const module = (match[2] ?? "")
      .split("/")
      .pop()
      ?.replace(/\.(js|ts)$/, "");

    return (match[1] ?? "")
      .split(",")
      .map((member) => member.trim())
      .filter((member) => member !== "" && !/^type\s/.test(member))
      .map((member) => ({
        module: module ?? "",
        name: (member.split(/\s+as\s+/)[0] ?? "").trim(),
      }));
  });
}

function importsAny(text: string, helpers: Record<string, string[]>): boolean {
  return importedValues(text).some((one) =>
    (helpers[one.module] ?? []).includes(one.name),
  );
}

const RUN_LOG_HELPERS = {
  "run-log": [
    "logDirectory",
    "openRunLog",
    "openPhasedRunLog",
    "recordRun",
    "listRuns",
    "readRun",
    "latestRun",
    "writeRunLog",
    "settleKilledRun",
  ],
  "run-log-path": ["runLogPath"],
};

const FINDINGS_HELPERS = {
  "findings-files": [
    "findingsFile",
    "findingsFolder",
    "readStoredFindings",
    "readStoredOverlays",
    "writeFindings",
    "readCommits",
    "stagePair",
    "settlePair",
    "removeCommit",
    "overlayFile",
    "overlayFolder",
    "commitsFolder",
  ],
};

const RUN_LOG_SPELLING = [
  singleLiteral(".recognizer/cache/log"),
  adjacentSegments("cache", "log"),
];

const FINDINGS_SPELLING = [
  singleLiteral(".recognizer/cache/findings"),
  adjacentSegments("cache", "findings"),
  FINDINGS_JOIN,
];

const BASELINES_SPELLING = [
  singleLiteral("baselines/violations.json"),
  adjacentSegments("baselines", "violations.json"),
];

const SCOPE = [
  "packages/core/src",
  "packages/cli/src",
  "packages/app/src",
  "packages/describers/claude/src",
  "packages/scanners/typescript/src",
];

function entityRule(
  id: string,
  spelling: RegExp[],
  helpers: Record<string, string[]>,
): Rule {
  return {
    id,
    scope: SCOPE,
    allowed: inAdapter,
    violates: (text) =>
      spelling.some((pattern) => pattern.test(text)) ||
      importsAny(text, helpers),
  };
}

export const RULES: Rule[] = [
  entityRule("run-log", RUN_LOG_SPELLING, RUN_LOG_HELPERS),
  entityRule("findings", FINDINGS_SPELLING, FINDINGS_HELPERS),
  entityRule("baselines", BASELINES_SPELLING, {}),
];

export const EXCEPTIONS: Exception[] = [];

export function readBaseline(path: string): string[] {
  return existsSync(path)
    ? readFileSync(path, "utf8")
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line !== "" && !line.startsWith("#"))
    : [];
}

export function checkBoundaries(options: {
  repositoryRoot: string;
  rules: Rule[];
  baseline: string[];
  exceptions: Exception[];
}): Record<string, RuleReport> {
  return Object.fromEntries(
    options.rules.map((rule) => {
      const files = rule.scope
        .flatMap((directory) =>
          filesUnder(join(options.repositoryRoot, directory)),
        )
        .map((file) => relative(options.repositoryRoot, file))
        .sort();
      const excepted = options.exceptions
        .filter((one) => one.rule === rule.id)
        .map((one) => one.path);
      const flagged = files.filter(
        (file) =>
          !rule.allowed(file) &&
          !excepted.includes(file) &&
          rule.violates(
            readFileSync(join(options.repositoryRoot, file), "utf8"),
          ),
      );
      const lines = options.baseline.filter((line) =>
        line.startsWith(`${rule.id} `),
      );

      return [
        rule.id,
        {
          flagged,
          excepted: files.filter((file) => excepted.includes(file)),
          unlisted: flagged.filter(
            (file) => !lines.includes(`${rule.id} ${file}`),
          ),
          stale: lines.filter(
            (line) => !flagged.includes(line.slice(rule.id.length + 1)),
          ),
        },
      ];
    }),
  );
}
