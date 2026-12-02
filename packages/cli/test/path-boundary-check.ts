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
    "runLogRelativePath",
    "openRunLog",
    "openPhasedRunLog",
    "recordRun",
    "listRuns",
    "readRun",
    "latestRun",
    "writeRunLog",
    "settleKilledRun",
  ],
  "run-log-files": [
    "logDirectory",
    "runLogRelativePath",
    "openRunLog",
    "openPhasedRunLog",
    "recordRun",
    "listRuns",
    "readRun",
    "latestRun",
    "writeRunLog",
    "settleKilledRun",
  ],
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
    "promotePair",
    "concludePair",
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

const SCAN_RUN_HELPERS = {
  "scan-run-paths": [
    "MARKER_FILE",
    "PROGRESS_FILE",
    "ANSWER_FILE",
    "markerPath",
    "progressPath",
    "answerPath",
  ],
  "scan-run-io": [
    "acquireMarker",
    "readLiveMarker",
    "readRun",
    "settleKilledMarker",
    "endedAtFor",
    "appendedLines",
    "awaitDescribeAnswer",
  ],
};

const STRUCTURE_OVERLAY_HELPERS = {
  "structure-overlay": ["structureOverlayFile", "writeStructureOverlay"],
};

const CONFIG_POLICY_HELPERS = {
  "config-files": ["configFile", "policyFile", "readConfig"],
};

const SERVE_SCRATCH_HELPERS = {};

const SCAN_RUN_SPELLING = [singleLiteral("scan-running")];

const STRUCTURE_OVERLAY_SPELLING = [
  singleLiteral("overlays/structure"),
  adjacentSegments("overlays", "structure.json"),
];

const CONFIG_POLICY_SPELLING = [
  singleLiteral(".recognizer/config.yaml", ".recognizer/policy.yaml"),
  adjacentSegments(".recognizer", "config.yaml"),
  adjacentSegments(".recognizer", "policy.yaml"),
];

const SERVE_SCRATCH_SPELLING = [/serve-\$\{/];

const RESPONSIBILITIES_SPELLING = [
  singleLiteral(".recognizer/responsibilities.json"),
  adjacentSegments(".recognizer", "responsibilities.json"),
];

const SCAN_CACHE_HELPERS = {
  "scan-cache-adapter": ["CACHE", "cacheFile", "readCachedRepository"],
  "cache-ignore": ["cacheFolderOf", "ensureCacheIgnore"],
};

const SCAN_CACHE_SPELLING = [
  new RegExp(
    `(${QUOTE})[^"'\`\\s]*\\.recognizer/cache(?:/scan\\.[^"'\`\\s]*)?\\1`,
  ),
  new RegExp(
    `${QUOTE}\\.recognizer${QUOTE}\\s*,\\s*${QUOTE}cache${QUOTE}(?!\\s*,\\s*${QUOTE}(?!scan\\.))`,
  ),
  /\.recognizer\$\{sep\}cache/,
];

const VIEW_FILES_SPELLING = [
  new RegExp(`(${QUOTE})[^"'\`\\s]*/\\.recognizer/views[^"'\`\\s]*\\1`),
  /`[^`]*\/\.recognizer\/views[^`]*`/,
  adjacentSegments("\\.recognizer", "views"),
];

const RECOGNIZER_FOLDER_SPELLING = [
  new RegExp(`(${QUOTE})(?::!)?\\.recognizer\\1(?!\\s*,\\s*[^\\s\\])}])`),
  /\$\{sep\}\.recognizer\$\{sep\}/,
];

const CONFIG_FILE_NAMES_SPELLING = [
  new RegExp(
    `(?<!\\.recognizer${QUOTE}\\s*,\\s*)(${QUOTE})(?:config|policy)\\.yaml\\1`,
  ),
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
  home?: string,
): Rule {
  return {
    id,
    scope: SCOPE,
    allowed: (path) => inAdapter(path) || path === home,
    violates: (text) =>
      spelling.some((pattern) => pattern.test(text)) ||
      importsAny(text, helpers),
  };
}

export const RULES: Rule[] = [
  entityRule("run-log", RUN_LOG_SPELLING, RUN_LOG_HELPERS),
  entityRule("findings", FINDINGS_SPELLING, FINDINGS_HELPERS),
  entityRule("baselines", BASELINES_SPELLING, {}),
  entityRule("scan-run-files", SCAN_RUN_SPELLING, SCAN_RUN_HELPERS),
  entityRule(
    "structure-overlay",
    STRUCTURE_OVERLAY_SPELLING,
    STRUCTURE_OVERLAY_HELPERS,
  ),
  entityRule("config-policy", CONFIG_POLICY_SPELLING, CONFIG_POLICY_HELPERS),
  entityRule("serve-scratch", SERVE_SCRATCH_SPELLING, SERVE_SCRATCH_HELPERS),
  entityRule("responsibilities", RESPONSIBILITIES_SPELLING, {}),
  entityRule("scan-cache", SCAN_CACHE_SPELLING, SCAN_CACHE_HELPERS),
  entityRule("view-files", VIEW_FILES_SPELLING, {}),
  entityRule(
    "recognizer-folder",
    RECOGNIZER_FOLDER_SPELLING,
    {},
    "packages/core/src/domain/shared/repository-root.value-object.ts",
  ),
  entityRule("config-file-names", CONFIG_FILE_NAMES_SPELLING, {}),
];

export const EXCEPTIONS: Exception[] = [
  {
    rule: "config-policy",
    path: "packages/core/src/domain/configuration/agent-deny-rules.specification.ts",
    reason:
      "the strings are permission rules for the coding agent's settings (`Read(!**/.recognizer/config.yaml)`); the file is never opened",
  },
  {
    rule: "scan-cache",
    path: "packages/scanners/typescript/src/history.ts",
    reason:
      "the TypeScript scanner is a standalone plugin that imports nothing from the CLI or core; it keeps its own run history under the cache folder it is given",
  },
  {
    rule: "scan-cache",
    path: "packages/scanners/typescript/src/survey.ts",
    reason:
      "the same plugin names the coverage report folder under the cache as a template it answers to core; it cannot import a path helper",
  },
  {
    rule: "recognizer-folder",
    path: "packages/scanners/typescript/src/cli.ts",
    reason:
      "the same plugin lists changed files with `:!.recognizer`, the pathspec `plugin-guide.ts` tells every scanner to use",
  },
];

export function parseBaseline(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("#"));
}

export function readBaseline(path: string): string[] {
  return existsSync(path) ? parseBaseline(readFileSync(path, "utf8")) : [];
}

export function baselineGrowth(
  baseline: string[],
  baselineAtMergeBase: string[],
): string[] {
  const known = new Set(baselineAtMergeBase);

  return baseline.filter((line) => !known.has(line));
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
