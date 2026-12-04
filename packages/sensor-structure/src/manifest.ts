import { readFileSync } from "node:fs";
import { PRINCIPLES } from "./principles.js";
import { findingEntries } from "./sentences.js";

export const PROTOCOL = 7;

export const NAME = "structure";

export const PROGRAM = "recognizer-sense-structure";

export const INSTALL =
  "brew upgrade kenmclennan/tap/recognizer-sense-structure || brew install kenmclennan/tap/recognizer-sense-structure";

export const LONG_FUNCTION_LIMIT_DEFAULT = 20;

export const WARNINGS = [
  "cycle",
  "orphan",
  "unused_exports",
  "private_imports",
  "long_function",
  "complexity",
];

export const HUGE_FUNCTION_LIMIT_DEFAULT = 50;

export const RETIRED_SETTINGS = [
  {
    key: "distance_threshold",
    type: "number",
    retired:
      "the stable abstractions warning it tuned is gone, so the setting did nothing",
  },
  {
    key: "hub_threshold",
    type: "integer",
    retired: "the hub warning it tuned is gone, so the setting did nothing",
  },
  {
    key: "instability_gap",
    type: "number",
    retired:
      "the stable dependencies warning it tuned is gone, so the setting did nothing",
  },
  {
    key: "composition_roots",
    type: "string",
    retired:
      "it only exempted the depending side of the stable dependencies warning, which is gone",
  },
  {
    key: "warnings.stable_abstractions",
    type: "boolean",
    retired: "the warning is gone, so the switch did nothing",
  },
  {
    key: "warnings.hub",
    type: "boolean",
    retired:
      "the hub warning rested on no published principle, so the switch did nothing",
  },
  {
    key: "warnings.stable_dependencies",
    type: "boolean",
    retired:
      "a folder is not a component, so the stable dependencies principle has nothing to apply to",
  },
  {
    key: "warnings.folder_cycle",
    type: "boolean",
    retired:
      "a folder declares no imports, so the warning had nothing of its own to report on a file (file-level cycles are still reported by the cycle warning)",
  },
  {
    key: "warnings.policy_drift",
    type: "boolean",
    retired:
      "a policy that is out of date is a problem with the policy file, not a finding about the code, so it is always reported and there is nothing to switch",
  },
] as const;

const PACKAGE_FILE = new URL("../package.json", import.meta.url);

export function packageVersion(): string {
  return (JSON.parse(readFileSync(PACKAGE_FILE, "utf8")) as { version: string })
    .version;
}

type Row = [string, string, string, "count" | "ratio", "high" | "low", string];

interface MetricEntry {
  name: string;
  label: string;
  title: string;
  help: string;
  type: "count" | "ratio";
  granularity: "module" | "member" | "folder";
  bad: "high" | "low";
  unlisted?: boolean;
}

const METRICS: MetricEntry[] = [
  {
    name: "complexity",
    label: "cc",
    title: "Complexity",
    help: "How many independent paths run through the function; more paths are harder to test and to change.",
    type: "count" as const,
    granularity: "member" as const,
    bad: "high" as const,
  },
  {
    name: "function_length",
    label: "len",
    title: "Function length",
    help: "How many lines the function's body has, not counting its signature.",
    type: "count" as const,
    granularity: "member" as const,
    bad: "high",
  },
  {
    name: "duplication",
    label: "dup",
    title: "Duplicated lines",
    help: "How many lines of the module sit in a structure written more than once.",
    type: "count",
    granularity: "module",
    bad: "high",
  },
  ...(
    [
      [
        "afferent",
        "ca",
        "Afferent coupling",
        "count",
        "high",
        "How many modules depend on this one.",
      ],
      [
        "efferent",
        "ce",
        "Efferent coupling",
        "count",
        "high",
        "How many modules this one depends on.",
      ],
      [
        "instability",
        "inst",
        "Instability",
        "ratio",
        "high",
        "Efferent coupling as a share of all coupling; absent when the module has no edges.",
      ],
      [
        "abstractness",
        "abs",
        "Abstractness",
        "ratio",
        "low",
        "1 for an interface, 0 for anything else.",
      ],
      [
        "folder_modules",
        "fm",
        "Folder modules",
        "count",
        "low",
        "How many modules the folder holds.",
      ],
      [
        "folder_afferent",
        "fca",
        "Folder afferent coupling",
        "count",
        "high",
        "How many modules outside the folder depend on it.",
      ],
      [
        "folder_efferent",
        "fce",
        "Folder efferent coupling",
        "count",
        "high",
        "How many modules outside the folder it depends on.",
      ],
      [
        "folder_instability",
        "finst",
        "Folder instability",
        "ratio",
        "high",
        "The folder's efferent coupling as a share of all its coupling.",
      ],
      [
        "folder_exported_members",
        "fem",
        "Folder exported members",
        "count",
        "low",
        "How many members the folder exports.",
      ],
      [
        "folder_abstract_members",
        "fam",
        "Folder abstract members",
        "count",
        "low",
        "How many of the folder's members are abstract.",
      ],
      [
        "folder_abstractness",
        "fabs",
        "Folder abstractness",
        "ratio",
        "low",
        "Abstract members as a share of exported members.",
      ],
      [
        "folder_distance",
        "fdist",
        "Folder distance",
        "ratio",
        "high",
        "How far the folder sits from the line between abstractness and instability.",
      ],
    ] as Row[]
  ).map(([name, label, title, type, bad, help]) => ({
    name,
    label,
    title,
    help,
    type,
    granularity: name.startsWith("folder_")
      ? ("folder" as const)
      : ("module" as const),
    bad,
    unlisted: true,
  })),
];

export function overlayMetrics() {
  return METRICS.map(({ name, type, granularity, bad }) => ({
    name,
    type,
    granularity,
    bad,
  }));
}

function scope() {
  return { scope: "repository" };
}

export function manifest() {
  return {
    kind: "sensor",
    name: NAME,
    display: "Structural",
    description:
      "Finds rule violations, cycles, orphans, private imports, long and complex functions and duplicated code from the scan.",
    version: packageVersion(),
    protocol: PROTOCOL,
    install: INSTALL,
    check: true,
    long_running: true,
    units: ["modules"],
    settings_title: "Structural analysis",
    placeholders: {
      warning: {
        values: WARNINGS,
        description: "the name of a structure warning",
      },
    },
    settings: [
      {
        key: "duplication",
        type: "boolean",
        ...scope(),
        description:
          "false switches the duplication check of structural analysis off; it runs with every scan by default",
        example: "duplication false",
      },
      {
        key: "duplication.threshold",
        type: "number",
        ...scope(),
        description:
          "the similarity two functions need to count as duplicates, above 0 and at most 1; default 0.82",
        example: "duplication.threshold 0.9",
        label: "Similarity",
        unit: "0 to 1",
        section: "Duplication",
        exclusiveMinimum: 0,
        maximum: 1,
        default: 0.82,
      },
      {
        key: "duplication.min_lines",
        type: "integer",
        ...scope(),
        description:
          "the fewest lines a function needs to be compared; default 4",
        example: "duplication.min_lines 6",
        label: "Fewest lines compared",
        unit: "lines",
        section: "Duplication",
        minimum: 1,
        default: 4,
      },
      {
        key: "duplication.pair_min_lines",
        type: "integer",
        ...scope(),
        description:
          "the fewest lines the shorter function of a pair needs; default 6",
        example: "duplication.pair_min_lines 8",
        label: "Shorter of a pair",
        unit: "lines",
        section: "Duplication",
        minimum: 1,
        default: 6,
      },
      {
        key: "duplication.min_nodes",
        type: "integer",
        ...scope(),
        description:
          "the fewest syntax nodes a function needs to be compared; default 20",
        example: "duplication.min_nodes 30",
        label: "Fewest syntax nodes",
        unit: "nodes",
        section: "Duplication",
        minimum: 1,
        default: 20,
      },
      {
        key: "warnings.<warning>",
        type: "boolean",
        ...scope(),
        description: `a switch for one structure warning: ${WARNINGS.join(", ")}`,
        example: "warnings.unused_exports true",
        labels: {
          cycle: "Import cycles",
          orphan: "Orphan files",
          private_imports: "Private imports",
          unused_exports: "Unused exports",
        },
        section: "Warnings",
        order: 1,
        defaults: {
          cycle: true,
          orphan: true,
          unused_exports: false,
          private_imports: true,
          long_function: true,
          complexity: true,
        },
      },
      {
        key: "warnings.long_function.limit",
        type: "integer",
        ...scope(),
        label: "Long function",
        unit: "lines",
        section: "Limits",
        order: 2,
        switch: { key: "warnings.long_function" },
        description:
          "the most lines a function's body may have, not counting its signature, before the long_function warning reports it; default 20 (Clean Code)",
        example: "warnings.long_function.limit 30",
        minimum: 1,
        default: LONG_FUNCTION_LIMIT_DEFAULT,
        limit: { metric: "function_length", direction: "above" },
      },
      {
        key: "warnings.complexity.limit",
        type: "integer",
        ...scope(),
        label: "Complexity",
        unit: "paths",
        section: "Limits",
        order: 3,
        switch: { key: "warnings.complexity" },
        description:
          "the most branch paths a function may have, as cyclomatic complexity, before the complexity warning reports it; default 10 (McCabe)",
        example: "warnings.complexity.limit 15",
        minimum: 1,
        default: 10,
        replaces: "sensors.thresholds.complexity.above",
        limit: { metric: "complexity", direction: "above" },
      },
      {
        key: "warnings.orphan.entry_points",
        type: "string",
        ...scope(),
        multi: true,
        description:
          "globs of the files the orphan and unused_exports warnings treat as entry points",
        example: "--add warnings.orphan.entry_points src/main.ts",
      },
      {
        key: "warnings.orphan.entry_annotations",
        type: "string",
        ...scope(),
        multi: true,
        description:
          "simple names of annotations that make a file an entry point for the orphan and unused_exports warnings, beside the shipped container annotations",
        example: "--add warnings.orphan.entry_annotations UseCase",
      },
      {
        key: "huge_function_limit",
        type: "integer",
        ...scope(),
        label: "Huge function",
        unit: "lines",
        section: "Limits",
        order: 4,
        default: HUGE_FUNCTION_LIMIT_DEFAULT,
        minimum: 1,
        description:
          "the length in lines above which a long function counts as huge, never below the long function limit",
        example: "huge_function_limit 50",
      },
      ...RETIRED_SETTINGS.map((setting) => ({
        ...setting,
        ...scope(),
        description: `retired: ${setting.retired}`,
        example: `--unset ${setting.key}`,
      })),
    ],
    metrics: METRICS,
    findings: findingEntries(),
    principles: PRINCIPLES,
    runs_tests: false,
    scoped: false,
    narrowed_by_policy: true,
  };
}

export function manifestText(): string {
  return `${JSON.stringify(manifest(), null, 2)}\n`;
}
