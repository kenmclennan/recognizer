import { LONG_FUNCTION } from "../function-length.js";
import type { LanguageRule } from "../language-rule.js";
import type { SensorFindingsHeader } from "../sensor-findings.js";
import type { StructureSettings } from "../structure-settings.js";
import {
  type LanguageUnchecked,
  RULE_KINDS,
  uncheckedByLanguageOf,
  uncheckedKindsOf,
} from "../unchecked-kinds.js";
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

export { type LanguageUnchecked, RULE_KINDS, uncheckedKindsOf };

export interface AnalysisDescriptor {
  manifest: ManifestFacts;
  limits: AnalysisLimits;
  unmeasured: string[];
  unchecked: string[];
  uncheckedByLanguage: LanguageUnchecked[];
  status: AnalysisStatus;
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
