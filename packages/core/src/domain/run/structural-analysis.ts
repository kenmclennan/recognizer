import { LONG_FUNCTION } from "../function-length.js";
import type { LanguageRule } from "../language-rule.js";
import type { SensorFindingsHeader } from "../sensor-findings.js";
import type { StructureSettings } from "../structure-settings.js";
import type { UnknownFiles } from "../unknown-files.js";
import { unmeasuredOf } from "../unmeasured-metrics.js";
import type { ManifestFacts } from "./sensor-registry.js";

export interface AnalysisLimits {
  longFunction: number;
  cells: {
    metric: string;
    direction: "above" | "below";
    value: number | null;
    tone: "amber" | "red";
  }[];
}

export type AnalysisStatus =
  | { status: "off" }
  | { status: "not run" }
  | {
      status: "ran";
      commit: string;
      modified: boolean;
      modifiedMs: number | null;
      unknownFiles?: UnknownFiles;
    };

export interface LanguageUnchecked {
  language: string;
  display: string;
  unchecked: string[];
}

export interface AnalysisDescriptor {
  manifest: ManifestFacts;
  limits: AnalysisLimits;
  unmeasured: string[];
  unchecked: string[];
  uncheckedByLanguage: LanguageUnchecked[];
  status: AnalysisStatus;
}

export const RULE_KINDS = ["test-file", "supertype", "private-import"] as const;

export function uncheckedKindsOf(rule: LanguageRule | null): string[] {
  const supplied = {
    "test-file": (rule?.test_files?.length ?? 0) > 0,
    supertype: rule?.supertype_links === true,
    "private-import": rule?.private_imports === true,
  };

  return RULE_KINDS.filter((kind) => !supplied[kind]);
}

function uncheckedByLanguageOf(
  rules: readonly LanguageRule[],
): LanguageUnchecked[] {
  const merged = new Map<string, LanguageRule>();

  for (const rule of rules) {
    const held = merged.get(rule.name);

    if (held === undefined) {
      merged.set(rule.name, {
        ...rule,
        test_files: [...(rule.test_files ?? [])],
      });

      continue;
    }

    merged.set(rule.name, {
      ...held,
      test_files: [...(held.test_files ?? []), ...(rule.test_files ?? [])],
      display:
        held.display === undefined || held.display === ""
          ? rule.display
          : held.display,
      supertype_links:
        held.supertype_links === true || rule.supertype_links === true,
      private_imports:
        held.private_imports === true || rule.private_imports === true,
    });
  }

  return [...merged.values()]
    .map((rule) => ({
      language: rule.name,
      display:
        rule.display !== undefined && rule.display !== ""
          ? rule.display
          : rule.name,
      unchecked: uncheckedKindsOf(rule),
    }))
    .filter(({ unchecked }) => unchecked.length > 0)
    .sort((a, b) =>
      a.language < b.language ? -1 : a.language > b.language ? 1 : 0,
    );
}

export const STRUCTURAL_ANALYSIS_MANIFEST: ManifestFacts = {
  display: "Structural analysis",
  description: "",
  runsTests: false,
  scoped: false,
  listed: false,
  findings: [],
  settings: [],
  metrics: [
    {
      name: "complexity",
      label: "cc",
      title: "Complexity",
      help: "Cyclomatic complexity of each function.",
      type: "count",
      granularity: "member",
      bad: "high",
    },
    {
      name: "function_length",
      label: "len",
      title: "Function length",
      help: "Lines in each function's body.",
      type: "count",
      granularity: "member",
      bad: "high",
    },
    {
      name: "duplication",
      label: "dup",
      title: "Duplication",
      help: "Lines in each file repeated elsewhere.",
      type: "count",
      granularity: "module",
      bad: "high",
    },
  ],
};

export function analysisLimitsOf(
  structure: StructureSettings | "off",
): AnalysisLimits {
  const off = structure === "off";

  return {
    longFunction:
      off || !structure.warnings.long_function
        ? LONG_FUNCTION
        : structure.long_function_limit,
    cells: [
      {
        metric: "complexity",
        direction: "above",
        value:
          off || !structure.warnings.complexity
            ? null
            : structure.complexity_limit,
        tone: "amber",
      },
    ],
  };
}

function statusOf(
  structure: StructureSettings | "off",
  stored: SensorFindingsHeader | null,
  modifiedMs: number | null,
): AnalysisStatus {
  if (structure === "off") {
    return { status: "off" };
  }

  if (stored === null) {
    return { status: "not run" };
  }

  return {
    status: "ran",
    commit: stored.commit,
    modified: stored.modified,
    modifiedMs,
    ...(stored.unknownFiles === undefined
      ? {}
      : { unknownFiles: stored.unknownFiles }),
  };
}

export function analysisDescriptorOf(
  structure: StructureSettings | "off",
  stored: SensorFindingsHeader | null = null,
  rules: readonly LanguageRule[] = [],
  modifiedMs: number | null = null,
): AnalysisDescriptor {
  return {
    manifest: STRUCTURAL_ANALYSIS_MANIFEST,
    limits: analysisLimitsOf(structure),
    unmeasured: unmeasuredOf(structure, stored),
    unchecked: uncheckedKindsOf(null),
    uncheckedByLanguage: uncheckedByLanguageOf(rules),
    status: statusOf(structure, stored, modifiedMs),
  };
}
