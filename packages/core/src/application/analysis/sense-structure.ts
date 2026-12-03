import { Finding } from "../../domain/analysis/finding.entity.js";
import type { LanguageBehaviour } from "../../domain/analysis/language-behaviour.value-object.js";
import { PolicyCheck } from "../../domain/analysis/policy-check.value-object.js";
import type {
  PolicyRule,
  ViolatedRule,
} from "../../domain/analysis/policy-rule.value-object.js";
import { UnknownLanguageFiles } from "../../domain/analysis/unknown-language-files.value-object.js";
import type { Warning } from "../../domain/analysis/warning.entity.js";
import { ViolationId } from "../../domain/history/violation-id.value-object.js";
import { principleOf } from "../../domain/principles.js";
import type { Repository } from "../../domain/repository.js";
import { MeasuredFiles } from "../../domain/sensing/measured-files.value-object.js";
import type { SensorFindings } from "../../domain/sensing/sensor-findings.value-object.js";
import {
  STRUCTURE_SENSOR_VERSION,
  type StructureSettings,
} from "../../domain/structure-settings.js";
import { longFunctionWarnings } from "./long-function-findings.js";
import { type FolderMetrics, measureFolders } from "./measure-folders.js";
import { type ModuleMetrics, measureModules } from "./measure-modules.js";
import { orphanWarnings } from "./orphan-findings.js";
import { privateImportsWarnings } from "./private-imports-findings.js";
import { unusedExportsWarnings } from "./unused-exports-findings.js";

export const STRUCTURE_SENSOR_NAME = "structure";

export interface MeasuredWarnings {
  duplication: Warning[] | null;
  complexity: Warning[] | null;
}

export interface StructureContext {
  commit: string;
  modified: boolean;
}

export interface StructureResult {
  document: SensorFindings;
  metrics: ModuleMetrics[];
  folder_metrics: FolderMetrics[];
}

export function measuredModules(
  repository: Repository,
  policy: readonly PolicyRule[] | null,
): Set<string> {
  return new Set(new PolicyCheck(repository, policy).keptGraph().ids);
}

export function violationPrinciple(rules: readonly ViolatedRule[]): string {
  return rules.some((rule) => rule.type === "level")
    ? "dependency-inversion-principle"
    : "repository-policy";
}

export function measuredInputs(repository: Repository): Record<string, string> {
  return new MeasuredFiles(repository, null).inputs();
}

export function senseStructure(
  repository: Repository,
  policy: readonly PolicyRule[] | null,
  settings: StructureSettings,
  context: StructureContext,
  behaviour: LanguageBehaviour,
  measured: MeasuredWarnings = { duplication: null, complexity: null },
): StructureResult {
  const findings: Finding[] = [];
  const seen = new Set<string>();
  const metrics: ModuleMetrics[] = [];
  const warnings: Warning[] = [];

  const addFinding = (finding: Finding) => {
    if (!seen.has(finding.id)) {
      seen.add(finding.id);
      findings.push(finding);
    }
  };

  const addWarning = (warning: Warning) => {
    if (!seen.has(warning.id)) {
      seen.add(warning.id);
      warnings.push(warning);
    }
  };

  if (policy !== null) {
    for (const violation of new PolicyCheck(repository, policy).violations()) {
      addFinding(
        Finding.stored({
          id: ViolationId.ofViolation(violation).value,
          kind: "rule-violation",
          severity: "violation",
          ...principleOf(violationPrinciple([violation.rule])),
          summary: violation.text(),
          files: [violation.file],
          dependencies: violation.dependencies.map((one) => ({
            from: violation.file,
            to: one.to,
            kind: one.kind,
            lines: one.lines,
            rules: [violation.rule],
          })),
        }),
      );
    }
  }

  const analysis = measureModules(repository, policy);

  metrics.push(...analysis.metrics);

  if (settings.warnings.cycle) {
    for (const warning of new PolicyCheck(
      repository,
      policy ?? [],
    ).cycleWarnings()) {
      addWarning(warning);
    }
  }

  const extra = [
    ...(settings.warnings.orphan
      ? orphanWarnings(
          repository,
          policy,
          settings.entry_points,
          settings.entry_annotations,
          behaviour,
        )
      : []),
    ...(settings.warnings.unused_exports
      ? unusedExportsWarnings(
          repository,
          policy,
          settings.entry_points,
          behaviour,
        )
      : []),
    ...(settings.warnings.private_imports
      ? privateImportsWarnings(repository, policy, behaviour)
      : []),
    ...(settings.warnings.long_function
      ? longFunctionWarnings(
          repository,
          policy,
          behaviour,
          settings.long_function_limit,
        )
      : []),
  ];

  for (const warning of extra) {
    addWarning(warning);
  }

  const folders = measureFolders(repository, policy);
  const unknownFiles = UnknownLanguageFiles.in(repository, behaviour).files();

  return {
    document: {
      sensor: {
        name: STRUCTURE_SENSOR_NAME,
        version: STRUCTURE_SENSOR_VERSION,
      },
      commit: context.commit,
      modified: context.modified,
      settings: {
        entry_points: [...settings.entry_points],
        entry_annotations: [...settings.entry_annotations],
        warnings: {
          cycle: settings.warnings.cycle,
          orphan: settings.warnings.orphan,
          unused_exports: settings.warnings.unused_exports,
          private_imports: settings.warnings.private_imports,
          long_function: settings.warnings.long_function,
          complexity: settings.warnings.complexity,
        },
        long_function_limit: settings.long_function_limit,
        ...(measured.complexity !== null
          ? { complexity_limit: settings.complexity_limit }
          : {}),
        ...(measured.duplication !== null && settings.duplication !== false
          ? { duplication: { ...settings.duplication } }
          : {}),
      },
      findings: [
        ...findings,
        ...warnings.map((warning) => warning.toFinding()),
        ...(measured.duplication ?? []).map((warning) => warning.toFinding()),
        ...(measured.complexity ?? []).map((warning) => warning.toFinding()),
      ],
      inputs: measuredInputs(repository),
      ...(unknownFiles === null ? {} : { unknownFiles }),
    },
    metrics,
    folder_metrics: folders.rows,
  };
}
