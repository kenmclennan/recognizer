import { LONG_FUNCTION } from "../function-length.js";
import type { SensorFindingsHeader } from "../sensor-findings.js";
import type { StructureSettings } from "../structure-settings.js";
import {
  complexityUnmeasured,
  duplicationUnmeasured,
} from "../unmeasured-metrics.js";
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

export interface AnalysisDescriptor {
  manifest: ManifestFacts;
  limits: AnalysisLimits;
  unmeasured: string[];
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

export function analysisDescriptorOf(
  structure: StructureSettings | "off",
  stored: SensorFindingsHeader | null = null,
): AnalysisDescriptor {
  return {
    manifest: STRUCTURAL_ANALYSIS_MANIFEST,
    limits: analysisLimitsOf(structure),
    unmeasured: unmeasuredOf(structure, stored),
  };
}

function unmeasuredOf(
  structure: StructureSettings | "off",
  stored: SensorFindingsHeader | null,
): string[] {
  if (structure === "off" || stored === null) {
    return [];
  }

  return [
    ...(duplicationUnmeasured(stored, structure) ? ["duplication"] : []),
    ...(complexityUnmeasured(stored, structure) ? ["complexity"] : []),
  ];
}
